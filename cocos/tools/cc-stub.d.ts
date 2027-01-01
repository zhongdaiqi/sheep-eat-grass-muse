// 本地 TS 检查用 cc 桩（不进游戏包）：真实类型由 Cocos Creator 提供。
declare module 'cc' {
    const _decorator: any;
    class Component { node: any; }
    class Node { [k: string]: any; constructor(name?: string); }
    class Vec2 { constructor(x?: number, y?: number); [k: string]: any; }
    class Vec3 { constructor(x?: number, y?: number, z?: number); [k: string]: any;
        static ONE: Vec3; clone(): Vec3; multiplyScalar(s: number): Vec3; add(v: Vec3): Vec3;
        static transformQuat(out: Vec3, v: Vec3, q: any): Vec3; }
    class Color { constructor(r?: number, g?: number, b?: number, a?: number);
        static WHITE: Color; static fromHEX(out: Color, hex: string): Color; r: number; g: number; b: number; a: number; }
    const Camera: any, Canvas: any, UITransform: any, Sprite: any, SpriteFrame: any,
          Label: any, Button: any, MeshRenderer: any, Material: any, Texture2D: any,
          resources: any, AudioSource: any, AudioClip: any, input: any, Input: any,
          EventTouch: any, tween: any, view: any, sys: any, Layers: any, utils: any,
          SpriteRenderer: any, HorizontalTextAlignment: any, ResolutionPolicy: any, gfx: any;
    type Camera = any; type Texture2D = any; type Canvas = any; type Label = any; type Material = any;
    type SpriteFrame = any; type AudioSource = any; type AudioClip = any; type EventTouch = any;
}
