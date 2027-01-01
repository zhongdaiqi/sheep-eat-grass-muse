// 小羊啃草 Cocos 版纯逻辑（无 cc 依赖，可 node 测试）
// 硬规则：一块块彩色草皮拼图案；羊分颜色，只吃同色暴露草皮；吃掉消失、无下层揭示；吃完通关。
import { LEVELS, LevelDef } from './levels';

export interface Sheep { id: number; color: number; bites: number; }
export interface EatenCell { r: number; c: number; color: number; sheepId: number; }
export interface GameState {
    level: number;          // 1-based
    board: number[][];      // -1 已吃/空，0..3 草皮颜色
    lanes: Sheep[][];       // 4 条队列，队首可派
    pens: (Sheep | null)[]; // 等候圈
    remaining: number;
    total: number;
    steps: number;
    result: 'win' | 'loss' | null;
    rescues: number;
}
export interface PlayResult {
    state: GameState;
    sent: Sheep | null;
    eaten: EatenCell[];
    blocked: string | null; // 'empty'|'full'|'over'
}

export const COLOR_NAMES = ['草绿', '金黄', '深蓝', '红草'];
export const PALETTE = ['#57a75a', '#e3b34a', '#4a8ac2', '#d95f4e']; // 绿/黄/蓝/红，与 v1.0.15 一致
export const MAX_RESCUES = 3;

export function readBoard(rows: string[]): number[][] {
    return rows.map(row => Array.from(row, ch => (ch === '.' ? -1 : Number(ch))));
}
export function remainingOf(board: number[][]): number {
    let n = 0;
    for (const row of board) for (const cell of row) if (cell >= 0) n++;
    return n;
}
/** 暴露判定：同色草皮在边缘，或四邻有已吃/空格，即可被同色羊吃。 */
export function exposedCells(board: number[][], color: number): [number, number][] {
    const H = board.length, W = board[0].length;
    const cells: [number, number][] = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        if (board[r][c] !== color) continue;
        if (r === 0 || r === H - 1 || c === 0 || c === W - 1 ||
            board[r - 1][c] < 0 || board[r + 1][c] < 0 ||
            board[r][c - 1] < 0 || board[r][c + 1] < 0) cells.push([r, c]);
    }
    return cells;
}

function buildLanes(def: LevelDef, board: number[][]): Sheep[][] {
    const totals = [0, 0, 0, 0];
    for (const row of board) for (const cell of row) if (cell >= 0) totals[cell]++;
    let id = 0;
    // 每色羊口数合计必须等于该色草皮数（不多不少，保证吃完即通关）
    return totals.map((total, color) => {
        const sheep: Sheep[] = [];
        let n = total;
        const cap = def.biteCap;
        while (n > 0) {
            const bites = Math.min(cap, n);
            // 避免最后一只只有 1 口：从上一只匀 2 口过来
            if (n - bites === 1 && bites > 2) { sheep.push({ id: id++, color, bites: bites - 2 }); n -= bites - 2; continue; }
            sheep.push({ id: id++, color, bites });
            n -= bites;
        }
        return sheep;
    });
}

export function setup(level: number): GameState {
    const def = LEVELS[(level - 1) % LEVELS.length];
    const board = readBoard(def.rows);
    const total = remainingOf(board);
    return {
        level, board, lanes: buildLanes(def, board),
        pens: Array(def.pens).fill(null),
        remaining: total, total, steps: 0, result: null, rescues: 0,
    };
}

function clone(state: GameState): GameState {
    return {
        ...state,
        board: state.board.map(r => r.slice()),
        lanes: state.lanes.map(q => q.map(s => ({ ...s }))),
        pens: state.pens.map(s => (s ? { ...s } : null)),
    };
}

/** 等候圈里的小羊自动啃同色暴露草皮，反复直到啃不动。返回吃掉顺序（动画用）。 */
function graze(state: GameState): EatenCell[] {
    const eaten: EatenCell[] = [];
    for (let changed = true; changed;) {
        changed = false;
        for (let i = 0; i < state.pens.length; i++) {
            const sheep = state.pens[i];
            if (!sheep || sheep.bites <= 0) continue;
            const cells = exposedCells(state.board, sheep.color).slice(0, sheep.bites);
            if (!cells.length) continue;
            for (const [r, c] of cells) {
                state.board[r][c] = -1;
                eaten.push({ r, c, color: sheep.color, sheepId: sheep.id });
            }
            sheep.bites -= cells.length;
            state.remaining -= cells.length;
            if (sheep.bites <= 0) state.pens[i] = null;
            changed = true;
        }
    }
    return eaten;
}

function settle(state: GameState): void {
    if (state.remaining <= 0) { state.result = 'win'; return; }
    const anyHead = state.lanes.some(q => q.length > 0);
    const freePen = state.pens.some(p => p === null);
    // 还有队首羊且有空圈可派，或圈里羊还能吃（graze 后已保证不能）→ 未卡死
    if (!anyHead || !freePen) {
        // 圈满且无羊能吃、或羊派完草没吃完 = 卡住（可看激励视频救援 +1 圈）
        const penCanEat = state.pens.some(s => s && exposedCells(state.board, s.color).length > 0);
        if (!penCanEat) state.result = 'loss';
    }
}

/** 点某条队列队首羊：派进等候圈并自动啃草。 */
export function play(state: GameState, lane: number): PlayResult {
    if (state.result) return { state, sent: null, eaten: [], blocked: 'over' };
    const head = state.lanes[lane]?.[0];
    if (!head) return { state, sent: null, eaten: [], blocked: 'empty' };
    const free = state.pens.indexOf(null);
    if (free < 0) return { state, sent: null, eaten: [], blocked: 'full' };
    const next = clone(state);
    const sent = next.lanes[lane].shift()!;
    next.pens[free] = sent;
    next.steps++;
    const eaten = graze(next);
    settle(next);
    return { state: next, sent, eaten, blocked: null };
}

/** 激励视频救援（完整看完才调用）：+1 等候圈并解除卡死，上限 MAX_RESCUES 次/关。 */
export function rescue(state: GameState): GameState | null {
    if (state.result !== 'loss' || state.rescues >= MAX_RESCUES) return null;
    const next = clone(state);
    next.pens.push(null);
    next.rescues++;
    next.result = null;
    graze(next);
    settle(next);
    return next;
}

/** 可解性求解：DFS 派羊顺序，带记忆。用于关卡自测。 */
export function findRoute(state: GameState, nodeLimit = 200000): number[] | null {
    const seen = new Set<string>();
    let nodes = 0;
    const key = (s: GameState) =>
        s.board.map(r => r.join(',')).join('/') + '|' +
        s.lanes.map(q => q.map(x => x.bites).join('.')).join('/') + '|' +
        s.pens.map(p => (p ? p.color + ':' + p.bites : '-')).join(',');
    const dfs = (s: GameState): number[] | null => {
        if (s.result === 'win') return [];
        if (s.result === 'loss' || ++nodes > nodeLimit) return null;
        const k = key(s);
        if (seen.has(k)) return null;
        seen.add(k);
        // 优先派能立刻吃到草的羊，搜索更快也更接近玩家直觉
        const order = [0, 1, 2, 3].filter(l => s.lanes[l].length)
            .sort((a, b) => exposedCells(s.board, s.lanes[b][0].color).length -
                             exposedCells(s.board, s.lanes[a][0].color).length);
        for (const lane of order) {
            const r = play(s, lane);
            if (r.blocked) continue;
            const rest = dfs(r.state);
            if (rest) return [lane, ...rest];
        }
        return null;
    };
    return dfs(state);
}
