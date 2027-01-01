// 小羊啃草 Cocos Creator 3.8 版主脚本：场景只挂本组件，其余全部代码动态搭建，
// 降低手写 scene JSON 出错率。预渲染真实草叶草皮精灵（等距排布）+ 精灵羊 + 木质UI。
// 草皮精灵由 tools/make-tiles.py 从真实草砖照片染色生成（低多边形面片路线已作废）。
// 玩法：一块块彩色草皮拼图案，羊只吃同色暴露草皮，吃掉消失，吃完通关。
import {
    _decorator, Component, Node, Vec2, Vec3, Color, Camera, Canvas, UITransform,
    Sprite, SpriteFrame, Label, Button, MeshRenderer, Material, resources,
    AudioSource, AudioClip, input, Input, EventTouch, tween, view, sys, Layers,
    utils, SpriteRenderer, HorizontalTextAlignment, ResolutionPolicy,
} from 'cc';
import { setup, play, rescue, exposedCells, GameState, Sheep, PALETTE } from './logic';
import { LEVELS } from './levels';
import { REWARDED_AD_UNIT_ID } from './ads-config';

const { ccclass } = _decorator;
declare const wx: any;

const TILE = 1.02;          // 草皮块间距
const TILE_H = 0.52;        // 草砖视觉厚度（粒子/啃草高度参照）
// 草皮精灵排布参数（与 tools/make-proof.py 合成图共用同一组数，改一处改两处）
const TILE_SPRITE_W = TILE * Math.SQRT2 * 0.94; // 精灵宽（世界单位），略小于菱形宽留沟槽露侧壁
const TILE_SQUASH = 0.94;   // 纵向压扁对齐等距投影
const TILE_ANCHOR = 0.417;  // 精灵内菱形中心距顶比例
const PATTERN_RAISE = 0.16; // 图案色高草抬升（世界单位）
const DESIGN_W = 750;

interface SheepView { node: Node; sheep: Sheep; baseScale: number; lane: number; pen: number; }

@ccclass('Game')
export class Game extends Component {
    private camera!: Camera;
    private canvas!: Canvas;
    private uiRoot!: Node;
    private world!: Node;
    private boardRoot!: Node;
    private sheepRoot!: Node;
    private state!: GameState;
    private level = 1;
    private busy = false;
    private tileNodes = new Map<string, Node>();
    private headViews: SheepView[] = [];
    private penViews: (SheepView | null)[] = [];
    private badgeLabels: { label: Label; view: SheepView }[] = [];
    private materials: Material[] = [];
    private tileFrames: (SpriteFrame | null)[] = [null, null, null, null];
    private islandFrame: SpriteFrame | null = null;
    private sheepFrames: (SpriteFrame | null)[] = [null, null, null, null];
    private scarfFrames: (SpriteFrame | null)[] = [null, null, null, null];
    private fluffyFrame: SpriteFrame | null = null;
    private shadowFrame: SpriteFrame | null = null;
    private bgFrame: SpriteFrame | null = null;
    private panelFrame: SpriteFrame | null = null;
    private leafFrame: SpriteFrame | null = null;
    private carrotFrame: SpriteFrame | null = null;
    private orthoH = 11;
    private right = new Vec3(1, 0, 0);
    private up = new Vec3(0, 1, 0);
    private fwd = new Vec3(0, 0, -1);
    private hudLabel!: Label;
    private tipLabel!: Label;
    private overlay!: Node;
    private overlayTitle!: Label;
    private overlaySub!: Label;
    private rescueBtn!: Node;
    private nextBtn!: Node;
    private bgm!: AudioSource;
    private sfx!: AudioSource;
    private clips = new Map<string, AudioClip>();
    private muted = false;
    private particles: { node: Node; vel: Vec3; life: number }[] = [];
    private time = 0;
    private ad: any = null;

    async start() {
        view.setDesignResolutionSize(DESIGN_W, 1334, ResolutionPolicy.FIXED_WIDTH);
        this.muted = sys.localStorage.getItem('sheep_muted') === '1'; // 无记录=声音默认开
        this.level = Math.max(1, parseInt(sys.localStorage.getItem('sheep_level') || '1', 10) || 1);
        this.buildSceneGraph();
        await this.loadAssets();
        this.buildStatic();
        this.loadLevel(this.level);
        input.on(Input.EventType.TOUCH_END, this.onTouch, this);
        this.setupShare();
        this.preloadAd();
    }

    // ---------- 场景搭建 ----------
    private buildSceneGraph() {
        const scene = this.node.scene!;
        let camNode = scene.getChildByName('Main Camera');
        if (!camNode) {
            camNode = new Node('Main Camera');
            scene.addChild(camNode);
            camNode.addComponent(Camera);
        }
        this.camera = camNode.getComponent(Camera)!;
        this.camera.projection = Camera.ProjectionType.ORTHO;
        this.camera.visibility = Layers.Enum.DEFAULT;
        this.camera.clearColor = new Color(135, 206, 250, 255);
        // 等距视角：方位45°、俯仰45°，菱形高宽比≈0.71，与海报一致
        camNode.setPosition(14, 19.8, 14);
        camNode.lookAt(new Vec3(0, 0, 0));
        const m = camNode.worldMatrix;
        Vec3.transformQuat(this.right, new Vec3(1, 0, 0), camNode.worldRotation);
        Vec3.transformQuat(this.up, new Vec3(0, 1, 0), camNode.worldRotation);
        Vec3.transformQuat(this.fwd, new Vec3(0, 0, -1), camNode.worldRotation);
        void m;

        let canvasNode = scene.getChildByName('Canvas');
        if (!canvasNode) {
            canvasNode = new Node('Canvas');
            canvasNode.layer = Layers.Enum.UI_2D;
            scene.addChild(canvasNode);
            canvasNode.addComponent(UITransform);
            const c = canvasNode.addComponent(Canvas);
            const uiCam = new Node('UICamera');
            uiCam.layer = Layers.Enum.UI_2D;
            canvasNode.addChild(uiCam);
            const cam = uiCam.addComponent(Camera);
            cam.projection = Camera.ProjectionType.ORTHO;
            cam.visibility = Layers.Enum.UI_2D;
            cam.priority = 10;
            cam.clearFlags = Camera.ClearFlag.DEPTH_ONLY;
            c.cameraComponent = cam;
        }
        this.canvas = canvasNode.getComponent(Canvas)!;
        if (!this.canvas.cameraComponent) {
            const uiCam = new Node('UICamera');
            uiCam.layer = Layers.Enum.UI_2D;
            uiCam.setPosition(0, 0, 1000);
            canvasNode.addChild(uiCam);
            const cam = uiCam.addComponent(Camera);
            cam.projection = Camera.ProjectionType.ORTHO;
            cam.visibility = Layers.Enum.UI_2D;
            cam.priority = 10;
            cam.clearFlags = Camera.ClearFlag.DEPTH_ONLY;
            this.canvas.cameraComponent = cam;
        }
        this.uiRoot = canvasNode;
        this.world = new Node('World'); scene.addChild(this.world);
        this.boardRoot = new Node('Board'); this.world.addChild(this.boardRoot);
        this.sheepRoot = new Node('Sheep'); this.world.addChild(this.sheepRoot);
        this.bgm = this.node.addComponent(AudioSource);
        this.sfx = this.node.addComponent(AudioSource);
    }

    private load<T>(path: string, type: any): Promise<T | null> {
        return new Promise(res => resources.load(path, type, (err: any, asset: any) => res(err ? null : asset)));
    }

    private async loadAssets() {
        for (let i = 0; i < 4; i++) {
            // 粒子用纯色材质（色板色）
            const mat = new Material();
            mat.initialize({ effectName: 'builtin-unlit' });
            const col = new Color(); Color.fromHEX(col, PALETTE[i]);
            mat.setProperty('mainColor', col);
            this.materials.push(mat);
            this.tileFrames[i] = await this.load<SpriteFrame>(`art/tile-c${i}/spriteFrame`, SpriteFrame);
            this.sheepFrames[i] = await this.load<SpriteFrame>(`art/sheep-c${i}/spriteFrame`, SpriteFrame);
            this.scarfFrames[i] = await this.load<SpriteFrame>(`art/scarf-c${i}/spriteFrame`, SpriteFrame);
        }
        this.islandFrame = await this.load<SpriteFrame>('art/island/spriteFrame', SpriteFrame);
        this.shadowFrame = await this.load<SpriteFrame>('art/shadow/spriteFrame', SpriteFrame);
        this.fluffyFrame = await this.load<SpriteFrame>('art/sheep-fluffy/spriteFrame', SpriteFrame);
        this.bgFrame = await this.load<SpriteFrame>('art/bg/spriteFrame', SpriteFrame);
        this.panelFrame = await this.load<SpriteFrame>('art/ui-panel/spriteFrame', SpriteFrame);
        this.leafFrame = await this.load<SpriteFrame>('art/ui-leaf/spriteFrame', SpriteFrame);
        this.carrotFrame = await this.load<SpriteFrame>('art/ui-carrot/spriteFrame', SpriteFrame);
        for (const name of ['bgm', 'grass-bite', 'bleat0', 'click', 'deny', 'win', 'unlock', 'hint']) {
            const clip = await this.load<AudioClip>(`audio/${name}`, AudioClip);
            if (clip) this.clips.set(name, clip);
        }
        const bgm = this.clips.get('bgm');
        if (bgm) { this.bgm.clip = bgm; this.bgm.loop = true; this.bgm.volume = 0.45; }
        if (!this.muted) this.bgm.play(); // 默认开；微信若拦截，首次触摸再播
    }

    private aspect() { const s = view.getVisibleSize(); return s.width / s.height; }
    private designH() { return DESIGN_W / this.aspect(); }

    private buildStatic() {
        // 背景大图（小屋/栅栏/山丘）放在棋盘后方，正对相机
        const bg = new Node('BG');
        const sr = bg.addComponent(SpriteRenderer);
        if (this.bgFrame) sr.spriteFrame = this.bgFrame;
        this.world.addChild(bg);
        bg.setPosition(this.fwd.clone().multiplyScalar(40));
        bg.lookAt(this.camera.node.worldPosition);
        const h = this.orthoH * 2 * 1.15;
        sr.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
        sr.size = new Vec2(h * this.aspect(), h);
        this.buildHud();
        this.buildOverlay();
    }

    private uiNode(name: string, x: number, y: number, w: number, h: number): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        const t = n.addComponent(UITransform);
        t.setContentSize(w, h);
        n.setPosition(x, y, 0);
        this.uiRoot.addChild(n);
        return n;
    }
    private makeLabel(parent: Node, text: string, size: number, color = new Color(255, 255, 255),
                      bold = true): Label {
        const n = new Node('label'); n.layer = Layers.Enum.UI_2D;
        parent.addChild(n);
        const t = n.addComponent(UITransform); t.setContentSize(700, size * 1.6);
        const l = n.addComponent(Label);
        l.string = text; l.fontSize = size; l.lineHeight = size * 1.25; l.color = color;
        l.horizontalAlign = HorizontalTextAlignment.CENTER;
        l.isBold = bold;
        l.enableOutline = true; l.outlineColor = new Color(74, 48, 24, 220); l.outlineWidth = 3;
        return l;
    }
    private makeButton(x: number, y: number, w: number, h: number, frame: SpriteFrame | null,
                       text: string, onClick: () => void): Node {
        const n = this.uiNode('btn', x, y, w, h);
        const sp = n.addComponent(Sprite);
        if (frame) { sp.spriteFrame = frame; sp.sizeMode = Sprite.SizeMode.CUSTOM; }
        const btn = n.addComponent(Button);
        btn.transition = Button.Transition.SCALE; btn.zoomScale = 0.92;
        n.on(Button.EventType.CLICK, onClick, this);
        if (text) {
            const l = this.makeLabel(n, text, Math.min(34, h * 0.34));
            l.node.setPosition(0, -h * 0.58, 0);
        }
        return n;
    }

    private buildHud() {
        const top = this.designH() / 2;
        const panel = this.uiNode('panel', 0, top - 78, 430, 156);
        const sp = panel.addComponent(Sprite);
        if (this.panelFrame) { sp.spriteFrame = this.panelFrame; sp.sizeMode = Sprite.SizeMode.CUSTOM; }
        this.hudLabel = this.makeLabel(panel, '', 46);
        this.tipLabel = this.makeLabel(this.uiNode('tip', 0, top - 185, 700, 44), '', 30,
                                       new Color(255, 252, 230));
        const bottom = -this.designH() / 2;
        this.makeButton(-262, bottom + 112, 150, 150, this.leafFrame, '提示', () => this.onHint());
        this.makeButton(262, bottom + 112, 150, 150, this.carrotFrame, '重开', () => {
            if (!this.busy) { this.playSfx('click'); this.loadLevel(this.level); }
        });
        const soundBtn = this.makeButton(320, top - 70, 76, 76, this.leafFrame, '', () => this.toggleMute());
        soundBtn.name = 'sound';
        this.refreshSoundLabel();
    }
    private refreshSoundLabel() {
        const btn = this.uiRoot.getChildByName('sound');
        if (!btn) return;
        let l = btn.getChildByName('soundLabel')?.getComponent(Label);
        if (!l) { l = this.makeLabel(btn, '', 40); l.node.name = 'soundLabel'; }
        l.string = this.muted ? '🔇' : '🔊';
    }
    private toggleMute() {
        this.muted = !this.muted;
        sys.localStorage.setItem('sheep_muted', this.muted ? '1' : '0');
        if (this.muted) this.bgm.pause(); else this.bgm.play();
        this.refreshSoundLabel();
    }

    private buildOverlay() {
        this.overlay = this.uiNode('overlay', 0, 60, 560, 520);
        const sp = this.overlay.addComponent(Sprite);
        if (this.panelFrame) { sp.spriteFrame = this.panelFrame; sp.sizeMode = Sprite.SizeMode.CUSTOM; }
        this.overlayTitle = this.makeLabel(this.overlay, '', 58);
        this.overlayTitle.node.setPosition(0, 150, 0);
        this.overlaySub = this.makeLabel(this.overlay, '', 32, new Color(255, 246, 220));
        this.overlaySub.node.setPosition(0, 70, 0);
        this.nextBtn = this.makeButton(0, 0, 170, 170, this.leafFrame, '下一关', () => {
            this.overlay.active = false; this.loadLevel(this.level + 1);
        });
        this.rescueBtn = this.makeButton(0, 0, 170, 170, this.carrotFrame, '看视频+1圈', () => this.onRescue());
        // 按钮挂到 overlay 下跟随显隐
        this.overlay.addChild(this.nextBtn); this.nextBtn.setPosition(-130, -110, 0);
        this.overlay.addChild(this.rescueBtn); this.rescueBtn.setPosition(130, -110, 0);
        const retry = this.makeButton(0, 0, 120, 120, this.leafFrame, '重开', () => {
            this.overlay.active = false; this.loadLevel(this.level);
        });
        this.overlay.addChild(retry); retry.setPosition(0, -110, 0);
        this.overlay.active = false;
    }

    // ---------- 关卡 ----------
    private loadLevel(level: number) {
        this.level = level;
        sys.localStorage.setItem('sheep_level', String(level));
        this.state = setup(level);
        this.busy = false;
        this.overlay.active = false;
        this.buildBoard();
        this.refreshSheep();
        this.refreshHud();
    }
    private refreshHud() {
        const def = LEVELS[(this.level - 1) % LEVELS.length];
        this.hudLabel.string = `第${this.level}关 ${def.name} · 还剩${this.state.remaining}口`;
        this.tipLabel.string = def.tip;
    }

    private boardOffset(): Vec3 { return this.up.clone().multiplyScalar(this.orthoH * 0.135); }
    private tilePos(r: number, c: number, H: number, W: number): Vec3 {
        return new Vec3((c - (W - 1) / 2) * TILE, 0, (r - (H - 1) / 2) * TILE).add(this.boardOffset());
    }

    private createMesh(geo: any) {
        const fn = (utils as any).MeshUtils?.createMesh ?? (utils as any).createMesh;
        return fn(geo);
    }
    private boxMesh(w: number, h: number, d: number, rot = 0) {
        // 小盒体（啃草粒子用，纯色材质）
        const x = w / 2, y = h / 2, z = d / 2;
        const faces: { n: number[]; v: number[][]; uv: number[][] }[] = [
            { n: [0, 1, 0], v: [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]], uv: [[0, 1], [1, 1], [1, 0.52], [0, 0.52]] }, // top
            { n: [0, 0, 1], v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], uv: [[0, 0], [1, 0], [1, 0.48], [0, 0.48]] },
            { n: [1, 0, 0], v: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], uv: [[0, 0], [1, 0], [1, 0.48], [0, 0.48]] },
            { n: [0, 0, -1], v: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], uv: [[0, 0], [1, 0], [1, 0.48], [0, 0.48]] },
            { n: [-1, 0, 0], v: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]], uv: [[0, 0], [1, 0], [1, 0.48], [0, 0.48]] },
            { n: [0, -1, 0], v: [[-x, -y, z], [x, -y, z], [x, -y, -z], [-x, -y, -z]], uv: [[0, 0], [1, 0], [1, 0.1], [0, 0.1]] },
        ];
        const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
        faces.forEach((f, fi) => {
            f.v.forEach((v, i) => {
                positions.push(...v); normals.push(...f.n);
                let [u, vv] = f.uv[i];
                if (fi === 0 && rot) { // 顶面草纹旋转变体，打破重复感
                    const cu = 0.5, cv = 0.76, du = u - cu, dv = (vv - cv) * 2;
                    const turns = [[du, dv], [dv / 2, -du * 2], [-du, -dv], [-dv / 2, du * 2]][rot % 4];
                    u = cu + turns[0]; vv = cv + turns[1] / 2;
                }
                uvs.push(u, vv);
            });
            const b = fi * 4; indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
        });
        return this.createMesh({ positions, normals, uvs, indices,
            minPos: new Vec3(-x, -y, -z), maxPos: new Vec3(x, y, z) });
    }

    private buildBoard() {
        this.boardRoot.destroyAllChildren();
        this.tileNodes.clear();
        const board = this.state.board;
        const H = board.length, W = board[0].length;
        // 按棋盘宽度定正交高度：菱形宽占屏 ~94%
        const diamondW = (W - 1 + H - 1) * TILE * Math.SQRT1_2 + TILE * Math.SQRT2;
        this.orthoH = diamondW / (2 * this.aspect() * 0.94);
        this.camera.orthoHeight = this.orthoH;
        // 岛基座精灵：暗绿草面菱形+厚侧壁，填草皮沟槽；投影在更后层
        const island = new Node('island');
        const im = island.addComponent(SpriteRenderer);
        if (this.islandFrame) im.spriteFrame = this.islandFrame;
        im.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
        const islandW = diamondW * 0.97 * (1024 / 984);
        const islandH = islandW * (800 / 1024);
        im.size = new Vec2(islandW, islandH);
        island.setPosition(this.boardOffset()
            .add(this.up.clone().multiplyScalar(-0.03 - (0.5 - 368 / 800) * islandH))
            .add(this.fwd.clone().multiplyScalar(0.3)));
        island.lookAt(this.camera.node.worldPosition);
        this.boardRoot.addChild(island);
        const shadow = new Node('shadow');
        const ss = shadow.addComponent(SpriteRenderer);
        if (this.shadowFrame) ss.spriteFrame = this.shadowFrame;
        ss.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
        ss.size = new Vec2(diamondW * 1.05, diamondW * 0.62);
        ss.color = new Color(30, 60, 30, 90);
        shadow.setPosition(this.boardOffset()
            .add(this.up.clone().multiplyScalar(-diamondW * 0.32))
            .add(this.fwd.clone().multiplyScalar(0.6)));
        shadow.lookAt(this.camera.node.worldPosition);
        this.boardRoot.addChild(shadow);

        for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
            const color = board[r][c];
            if (color < 0) continue;
            const n = new Node(`tile-${r}-${c}`);
            const sr = n.addComponent(SpriteRenderer);
            const frame = this.tileFrames[color];
            if (frame) sr.spriteFrame = frame;
            sr.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
            // 绿底矮草 512x466，图案色高草 512x540（make-tiles.py 烘焙）
            const aspect = color === 0 ? 466 / 512 : 540 / 512;
            const sh = TILE_SPRITE_W * aspect * TILE_SQUASH;
            sr.size = new Vec2(TILE_SPRITE_W, sh);
            if ((r * 3 + c) % 2) sr.flipX = true; // 镜像变体打破重复感
            const tint = 242 + (((r * 31 + c * 17) % 7) / 6) * 13;
            sr.color = new Color(tint, tint, tint, 255);
            const p = this.tilePos(r, c, H, W);
            // 精灵中心在菱形中心下方；图案色抬升；前排向相机靠拢保证遮挡顺序
            const lift = (color !== 0 ? PATTERN_RAISE : 0) - (0.5 - TILE_ANCHOR) * sh;
            n.setPosition(p.add(this.up.clone().multiplyScalar(lift))
                           .add(this.fwd.clone().multiplyScalar(-(r + c) * 0.04)));
            n.lookAt(this.camera.node.worldPosition);
            this.boardRoot.addChild(n);
            this.tileNodes.set(`${r},${c}`, n);
        }
        // 背景随 ortho 更新尺寸
        const bg = this.world.getChildByName('BG');
        if (bg) {
            const sr = bg.getComponent(SpriteRenderer)!;
            const h = this.orthoH * 2 * 1.15;
            sr.size = new Vec2(h * this.aspect(), h);
        }
    }

    // ---------- 羊 ----------
    private screenOffset(rightAmt: number, upAmt: number, towardCam: number): Vec3 {
        return this.right.clone().multiplyScalar(rightAmt)
            .add(this.up.clone().multiplyScalar(upAmt))
            .add(this.fwd.clone().multiplyScalar(-towardCam));
    }
    private makeSheepNode(sheep: Sheep, height: number): Node {
        const n = new Node(`sheep-${sheep.id}`);
        const sr = n.addComponent(SpriteRenderer);
        const frame = this.fluffyFrame || this.sheepFrames[sheep.color];
        if (frame) sr.spriteFrame = frame;
        sr.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
        sr.size = new Vec2(height * 0.95, height);
        n.lookAt(this.camera.node.worldPosition);
        // 接触阴影
        const sh = new Node('contact');
        const ss = sh.addComponent(SpriteRenderer);
        if (this.shadowFrame) ss.spriteFrame = this.shadowFrame;
        ss.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
        ss.size = new Vec2(height * 0.95, height * 0.34);
        const col = new Color(); Color.fromHEX(col, PALETTE[sheep.color]);
        ss.color = new Color(col.r, col.g, col.b, 120);
        sh.setPosition(0, -height * 0.48, 0.05);
        n.addChild(sh);
        // 彩色围巾标识羊的颜色（羊身保持海报白蓬松）
        const scarf = new Node('scarf');
        const scr = scarf.addComponent(SpriteRenderer);
        const sf = this.scarfFrames[sheep.color];
        if (sf) scr.spriteFrame = sf;
        scr.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
        scr.size = new Vec2(height * 0.78, height * 0.39);
        scarf.setPosition(0, -height * 0.30, -0.06);
        n.addChild(scarf);
        return n;
    }

    private refreshSheep() {
        this.sheepRoot.destroyAllChildren();
        for (const b of this.badgeLabels) b.label.node.destroy();
        this.badgeLabels = [];
        this.headViews = [];
        this.penViews = this.state.pens.map(() => null);
        const leaderH = this.orthoH * 2 * 0.16;    // 队首高占屏 ~16%
        const queueY = -this.orthoH * 0.615;
        const spacing = this.orthoH * 2 * this.aspect() / 4.6;
        for (let lane = 0; lane < 4; lane++) {
            const queue = this.state.lanes[lane];
            const x = (lane - 1.5) * spacing;
            // 下一只（75% 大小，靠后上方露出）
            if (queue[1]) {
                const peek = this.makeSheepNode(queue[1], leaderH * 0.72);
                peek.setPosition(this.screenOffset(x + spacing * 0.16, queueY + leaderH * 0.34, 1.2));
                this.sheepRoot.addChild(peek);
            }
            if (queue[0]) {
                const node = this.makeSheepNode(queue[0], leaderH);
                node.setPosition(this.screenOffset(x, queueY, 2.2));
                this.sheepRoot.addChild(node);
                const view: SheepView = { node, sheep: queue[0], baseScale: 1, lane, pen: -1 };
                this.headViews.push(view);
                this.addBadge(view);
            }
        }
        // 等候圈一排（棋盘与队列之间）
        const penY = -this.orthoH * 0.37;
        const pens = this.state.pens.length;
        for (let i = 0; i < pens; i++) {
            const x = (i - (pens - 1) / 2) * spacing * 0.92;
            const ring = new Node('pen-ring');
            const sr = ring.addComponent(SpriteRenderer);
            if (this.shadowFrame) sr.spriteFrame = this.shadowFrame;
            sr.sizeMode = SpriteRenderer.SizeMode.CUSTOM;
            sr.size = new Vec2(leaderH * 0.85, leaderH * 0.34);
            sr.color = new Color(255, 250, 225, 150);
            ring.setPosition(this.screenOffset(x, penY - leaderH * 0.30, 1.6));
            ring.lookAt(this.camera.node.worldPosition);
            this.sheepRoot.addChild(ring);
            const sheep = this.state.pens[i];
            if (sheep) {
                const node = this.makeSheepNode(sheep, leaderH * 0.62);
                node.setPosition(this.screenOffset(x, penY, 1.8));
                this.sheepRoot.addChild(node);
                const view: SheepView = { node, sheep, baseScale: 1, lane: -1, pen: i };
                this.penViews[i] = view;
                this.addBadge(view);
            }
        }
    }
    private addBadge(view: SheepView) {
        const n = this.uiNode('badge', 0, 0, 120, 44);
        const label = this.makeLabel(n, `${view.sheep.bites}口`, 34);
        const col = new Color(); Color.fromHEX(col, PALETTE[view.sheep.color]);
        label.color = new Color(255, 255, 255);
        label.outlineColor = new Color(col.r, col.g, col.b, 255);
        this.badgeLabels.push({ label, view });
    }

    // ---------- 交互 ----------
    private onTouch(event: EventTouch) {
        if (!this.muted && this.bgm.clip && !this.bgm.playing) this.bgm.play();
        if (this.busy || this.state.result) return;
        const loc = event.getLocation();
        const size = view.getVisibleSize();
        let best: SheepView | null = null, bestDist = 1e9;
        for (const v of this.headViews) {
            const sp = new Vec3();
            this.camera.worldToScreen(v.node.worldPosition, sp);
            const d = Math.hypot(sp.x - loc.x, sp.y - loc.y);
            if (d < bestDist) { bestDist = d; best = v; }
        }
        if (best && bestDist < size.width * 0.16) this.dispatch(best.lane);
    }

    private onHint() {
        if (this.busy || this.state.result) return;
        this.playSfx('hint');
        const lane = [0, 1, 2, 3].find(l => this.state.lanes[l][0] &&
            exposedCells(this.state.board, this.state.lanes[l][0].color).length > 0);
        const view = this.headViews.find(v => v.lane === lane);
        if (view) {
            tween(view.node).to(0.16, { scale: new Vec3(1.22, 1.22, 1.22) })
                .to(0.16, { scale: Vec3.ONE }).union().repeat(3).start();
            this.tipLabel.string = '点这只小羊，它能吃到同色的草！';
        } else {
            this.tipLabel.string = '队首小羊暂时吃不到，先派一只进等候圈';
        }
    }

    private async dispatch(lane: number) {
        const result = play(this.state, lane);
        if (result.blocked) {
            this.playSfx('deny');
            this.tipLabel.string = result.blocked === 'full' ? '等候圈满啦！' : '这条队列没有小羊了';
            const view = this.headViews.find(v => v.lane === lane);
            if (view) tween(view.node).by(0.07, { position: this.right.clone().multiplyScalar(0.14) })
                .by(0.14, { position: this.right.clone().multiplyScalar(-0.28) })
                .by(0.07, { position: this.right.clone().multiplyScalar(0.14) }).start();
            return;
        }
        this.busy = true;
        this.state = result.state;
        this.playSfx('bleat0');
        this.refreshSheep();
        // 吃完口数归零的羊已离开等候圈，补一只动画替身去啃草，啃完再刷新消失
        const eaterIds = [...new Set(result.eaten.map(e => e.sheepId))];
        for (const id of eaterIds) {
            if (this.penViews.some(v => v && v.sheep.id === id)) continue;
            const e = result.eaten.find(x => x.sheepId === id)!;
            const ghost: Sheep = { id, color: e.color, bites: result.eaten.filter(x => x.sheepId === id).length };
            const node = this.makeSheepNode(ghost, this.orthoH * 2 * 0.16 * 0.62);
            const slot = Math.max(0, this.penViews.findIndex(v => !v));
            const spacing = this.orthoH * 2 * this.aspect() / 4.6;
            const x = (slot - (this.state.pens.length - 1) / 2) * spacing * 0.92;
            node.setPosition(this.screenOffset(x, -this.orthoH * 0.37, 1.8));
            this.sheepRoot.addChild(node);
            const view: SheepView = { node, sheep: ghost, baseScale: 1, lane: -1, pen: slot };
            if (slot < this.penViews.length) this.penViews[slot] = view; else this.penViews.push(view);
            this.addBadge(view);
        }
        this.refreshHud();
        await this.animateEaten(result.eaten.map(e => ({ ...e })));
        this.refreshSheep();
        this.refreshHud();
        this.busy = false;
        if (this.state.result === 'win') this.onWin();
        else if (this.state.result === 'loss') this.onLoss();
    }

    private wait(ms: number) { return new Promise<void>(res => setTimeout(res, ms)); }

    private async animateEaten(eaten: { r: number; c: number; color: number; sheepId: number }[]) {
        const H = this.state.board.length, W = this.state.board[0].length;
        let combo = 0;
        for (const e of eaten) {
            combo++;
            const tile = this.tileNodes.get(`${e.r},${e.c}`);
            const penView = this.penViews.find(v => v && v.sheep.id === e.sheepId);
            const p = this.tilePos(e.r, e.c, H, W);
            if (penView) {
                const target = p.clone().add(new Vec3(0, this.orthoH * 0.16, 0))
                    .add(this.fwd.clone().multiplyScalar(-1.4));
                await new Promise<void>(res => {
                    tween(penView.node).to(0.16, { position: target }, { easing: 'quadOut' })
                        .call(() => res()).start();
                });
                // 啃一口：压扁回弹
                tween(penView.node).to(0.07, { scale: new Vec3(1.12, 0.84, 1) })
                    .to(0.09, { scale: Vec3.ONE }).start();
            }
            if (tile) {
                this.burst(p.clone().add(new Vec3(0, TILE_H, 0)), e.color);
                const tp = tile.position.clone().add(this.up.clone().multiplyScalar(0.35));
                tween(tile).to(0.16, { scale: new Vec3(0.01, 0.01, 0.01), position: tp })
                    .call(() => tile.destroy()).start();
                this.tileNodes.delete(`${e.r},${e.c}`);
            }
            this.playSfx('grass-bite', 0.7 + Math.min(0.5, combo * 0.04));
            if (combo >= 5) this.tipLabel.string = `连吃${combo}口，太爽啦！`;
            await this.wait(Math.max(55, 170 - combo * 14)); // 连吃加速
        }
    }

    private burst(pos: Vec3, colorIdx: number) {
        const col = new Color(); Color.fromHEX(col, PALETTE[colorIdx]);
        for (let i = 0; i < 7; i++) {
            const n = new Node('particle');
            const mr = n.addComponent(MeshRenderer);
            mr.mesh = this.boxMesh(0.09, 0.16, 0.09);
            mr.material = this.materials[colorIdx];
            n.setPosition(pos);
            n.setRotationFromEuler(Math.random() * 90, Math.random() * 90, 0);
            this.world.addChild(n);
            const vel = new Vec3((Math.random() - 0.5) * 2.4, 2.2 + Math.random() * 1.6,
                                 (Math.random() - 0.5) * 2.4);
            this.particles.push({ node: n, vel, life: 0.55 });
            void col;
        }
    }

    private onWin() {
        this.playSfx('win');
        const stars = this.state.steps <= 14 ? '★★★' : this.state.steps <= 18 ? '★★☆' : '★☆☆';
        this.overlayTitle.string = '通关啦！';
        this.overlaySub.string = `${stars}  派了${this.state.steps}只小羊`;
        this.nextBtn.active = true;
        this.rescueBtn.active = false;
        this.overlay.active = true;
    }
    private onLoss() {
        this.playSfx('deny');
        this.overlayTitle.string = '卡住啦';
        this.overlaySub.string = this.state.rescues < 3
            ? '等候圈满了，看个视频多加一个圈？' : '救援次数用完啦，重开试试';
        this.nextBtn.active = false;
        this.rescueBtn.active = this.state.rescues < 3;
        this.overlay.active = true;
    }

    // ---------- 广告（IAA 激励视频，完整看完才奖励） ----------
    private preloadAd() {
        if (typeof wx === 'undefined' || !wx.createRewardedVideoAd) return;
        try {
            this.ad = wx.createRewardedVideoAd({ adUnitId: REWARDED_AD_UNIT_ID });
            this.ad.load().catch(() => {});
        } catch { this.ad = null; }
    }
    private async onRescue() {
        if (typeof wx === 'undefined' || !this.ad) {
            this.overlaySub.string = '当前环境没有广告，无法救援';
            return;
        }
        const earned = await new Promise<boolean>(resolve => {
            let done = false;
            const onClose = (res: any) => { if (!done) { done = true; cleanup(); resolve(res?.isEnded === true); } };
            const onError = () => { if (!done) { done = true; cleanup(); resolve(false); } };
            const cleanup = () => { this.ad.offClose(onClose); this.ad.offError(onError); };
            this.ad.onClose(onClose); this.ad.onError(onError);
            this.ad.show().catch(() => this.ad.load().then(() => this.ad.show()).catch(onError));
        });
        if (!earned) { this.overlaySub.string = '没看完广告，不发奖励哦'; return; }
        const next = rescue(this.state);
        if (next) {
            this.state = next;
            this.overlay.active = false;
            this.playSfx('unlock');
            this.refreshSheep(); this.refreshHud();
            this.tipLabel.string = '多了一个等候圈，继续啃！';
            if (this.state.result === 'win') this.onWin();
            else if (this.state.result === 'loss') this.onLoss();
        }
    }

    private setupShare() {
        if (typeof wx === 'undefined') return;
        try {
            wx.showShareMenu?.({ menus: ['shareAppMessage', 'shareTimeline'] });
            wx.onShareAppMessage?.(() => ({ title: '小羊啃草：一块块彩色草皮，小羊只吃同色！' }));
            wx.onShareTimeline?.(() => ({ title: '小羊啃草：一块块彩色草皮，小羊只吃同色！' }));
        } catch { /* 非微信环境忽略 */ }
    }

    private playSfx(name: string, volume = 0.9) {
        if (this.muted) return;
        const clip = this.clips.get(name);
        if (clip) this.sfx.playOneShot(clip, volume);
    }

    update(dt: number) {
        this.time += dt;
        // 队首羊呼吸
        for (const v of this.headViews) {
            if (!v.node.isValid) continue;
            const s = 1 + Math.sin(this.time * 2.6 + v.lane * 1.3) * 0.025;
            if (!this.busy) v.node.setScale(s, 2 - s > 0 ? 1 / s : 1, 1);
        }
        // 徽章跟随羊（投影到 UI）
        const size = view.getVisibleSize();
        for (const b of this.badgeLabels) {
            if (!b.view.node.isValid) { b.label.node.active = false; continue; }
            const sp = new Vec3();
            this.camera.worldToScreen(b.view.node.worldPosition, sp);
            const fx = sp.x / size.width, fy = sp.y / size.height;
            b.label.node.parent!.setPosition((fx - 0.5) * DESIGN_W,
                (fy - 0.5) * this.designH() - 64, 0);
            b.label.string = `${b.view.sheep.bites}口`;
        }
        // 粒子
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            p.vel.y -= 7 * dt;
            p.node.setPosition(p.node.position.clone().add(p.vel.clone().multiplyScalar(dt)));
            if (p.life <= 0) { p.node.destroy(); this.particles.splice(i, 1); }
        }
    }
}
