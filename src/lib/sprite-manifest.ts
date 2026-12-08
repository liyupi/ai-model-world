import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FALLBACK_ANCHORS, FRAME_SIZE, type Box, type SpriteAnchors } from './sprite-anchors';

export { FALLBACK_ANCHORS, FRAME_SIZE, type Box, type SpriteAnchors };

/**
 * 精灵图清单。
 *
 * 除了「哪些角色有图」之外，最重要的是 `anchors`——
 * 合成时实测出来的头部、颅骨、身体包围盒。
 *
 * 状态叠加层（皇冠、光环、雾气）从 PNG 里拆出来交给前端之后，
 * 前端就得知道「头在哪」。而头的位置随体型、发型体积、有没有戴耳机而变：
 * 实测 Qwen3.8 Max 的颅骨顶在 y=19，Claude Fable 5 在 y=16，
 * 差的这 3 像素在两倍显示下就是 6 像素，硬编码百分比一定会有角色戴歪。
 */

interface Manifest {
  overlaysBaked?: boolean;
  frame?: { size: number; columns: number; rows: number };
  sprites?: Record<string, { anchors?: SpriteAnchors }>;
}

const MANIFEST_PATH = join(process.cwd(), 'public', 'sprites', 'manifest.json');

let cached: Manifest | null = null;

function load(): Manifest {
  if (cached) return cached;
  if (!existsSync(MANIFEST_PATH)) {
    cached = {};
    return cached;
  }
  try {
    cached = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Manifest;
  } catch {
    cached = {};
  }
  return cached;
}

export function anchorsFor(slug: string): SpriteAnchors {
  return load().sprites?.[slug]?.anchors ?? FALLBACK_ANCHORS;
}

export function overlaysBaked(): boolean {
  // 读不到清单时保守地认为已烘焙：宁可少画一顶皇冠，也不要画出两顶
  return load().overlaysBaked !== false;
}
