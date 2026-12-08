/**
 * 精灵图锚点的纯类型与常量。
 *
 * 与读取 manifest.json 的 `sprite-manifest.ts` 分离，
 * 让客户端组件（如首页折叠区按需渲染的 ModelRoom）也能安全引入，不触碰 `node:fs`。
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpriteAnchors {
  /** 含头发的头部整体，光环与星星浮在它上方 */
  head: Box;
  /** 颅骨，皇冠压在它顶上 */
  skull: Box;
  /** 不含影子的整个人，脚底是 y + height */
  body: Box;
}

/** 锚点坐标所在的画布边长，用来把像素换算成百分比 */
export const FRAME_SIZE = 64;

/**
 * 缺锚点时的兜底，取自全量的中位数。
 * 精灵图缺失或清单损坏时叠加层仍然画得出来，只是位置不那么贴合。
 */
export const FALLBACK_ANCHORS: SpriteAnchors = {
  head: { x: 20, y: 11, width: 24, height: 29 },
  skull: { x: 21, y: 17, width: 22, height: 22 },
  body: { x: 18, y: 11, width: 28, height: 51 },
};
