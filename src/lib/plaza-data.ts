import type { CharacterVisual, ComputerResult, Tier, VisualPruning } from './derive';
import type { AptitudeRow } from './aptitude';
import type { Trait } from './traits';
import type { SpriteAnchors } from './sprite-anchors';
import type { StatRowModel } from '@/components/character/StatRow';
import type { Continent } from './types';

/**
 * 广场单间屋子的预计算数据契约（纯 JSON 可序列化）。
 *
 * 服务端渲染主力区与客户端按需展开的折叠区（plaza-more.json）共用这一份结构，
 * 让两边复用同一个 ModelRoom 组件，外观与交互 100% 一致，同时避免把整份 ModelRecord
 * 塞进客户端数据文件。
 */
export interface RoomCardData {
  id: string;
  continent: Continent;
  visual: CharacterVisual;
  hasSprite: boolean;
  traits: Trait[];
  shelf: Tier | null;
  dust: number | null;
  computer: ComputerResult;
  aptitude: AptitudeRow;
  persona: string;
  anchors: SpriteAnchors;
  stat: StatRowModel;
  releaseDate: string | null;
  newer: {
    slug: string;
    name: string;
    releaseDate: string | null;
  } | null;
}

/** 首页「其他 N 家厂商」折叠区的静态数据文件结构（/plaza-more.json） */
export interface PlazaMoreData {
  overlaysNeeded: boolean;
  pruning: VisualPruning;
  byContinent: Record<Continent, RoomCardData[]>;
}
