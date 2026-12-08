import type { Continent, ModelRecord, Vendor, WorldSnapshot } from './types';
import {
  bookshelfOf,
  buildScales,
  buildVisualPruning,
  rankByEci,
  shelfDustOf,
  visualOf,
  type VisualPruning,
} from './derive';
import { assignTraits, buildTraitContext } from './traits';
import { buildAptitudeScale } from './aptitude';
import { buildPersonaContext, personaFor } from './persona';
import { buildPlazaRoster, newerThanFlagship, type ContinentRoster, type PlazaTier, type RosterEntry } from './roster';
import { anchorsFor } from './sprite-manifest';
import { canonicalVendorId, VENDOR_REGISTRY } from '@/data/vendor-registry';
import { attributionFor, loadAttribution } from './attribution';
import type { PlazaMoreData, RoomCardData } from './plaza-data';

/**
 * 服务端组装广场数据：首页主力区（SSR）与长尾折叠区（/plaza-more.json）共用这一份计算，
 * 确保分位标尺、标签稀有度、视觉裁剪在两处 100% 同源，不产生漂移。
 */

export interface PlazaStreet {
  tier: PlazaTier;
  cards: RoomCardData[];
}

export interface PlazaContinentView {
  continent: Continent;
  featuredCount: number;
  streets: PlazaStreet[];
  othersCount: number;
}

export interface PlazaPrepared {
  rosters: ContinentRoster[];
  continents: PlazaContinentView[];
  pruning: VisualPruning;
  more: PlazaMoreData;
}

const TIER_ORDER: PlazaTier[] = ['top', 'main', 'unscored'];

export function preparePlaza(
  snapshot: WorldSnapshot,
  spriteSlugs: ReadonlySet<string>,
  overlaysNeeded: boolean,
): PlazaPrepared {
  const now = new Date(snapshot.generatedAt);
  const registryHas = (id: string) => canonicalVendorId(id) in VENDOR_REGISTRY;
  const rosters = buildPlazaRoster(snapshot.models, snapshot.vendors, now, registryHas);

  const attribution = loadAttribution();
  const proIsThirdParty = (id: string) =>
    attributionFor(attribution, id, 'swe_bench_pro')?.attributionType === 'third-party';

  const allModels = snapshot.models;
  const vendors: Vendor[] = snapshot.vendors;

  const ranks = rankByEci(allModels);
  const scales = buildScales(allModels, proIsThirdParty);
  const traitCtx = buildTraitContext(allModels);
  const displayed = rosters.flatMap((r) => [...r.entries, ...r.others].map((e) => e.model));
  const traitMap = assignTraits(displayed, traitCtx, now);
  const aptitude = buildAptitudeScale(allModels);
  const personaCtx = buildPersonaContext(allModels, vendors);
  const pruning = buildVisualPruning(displayed, scales);

  const byVendor = new Map<string, ModelRecord[]>();
  for (const m of allModels) {
    const list = byVendor.get(m.vendorId);
    if (list) list.push(m);
    else byVendor.set(m.vendorId, [m]);
  }

  const toCard = (continent: Continent, entry: RosterEntry): RoomCardData => {
    const m = entry.model;
    const visual = visualOf(m, ranks.get(m.id) ?? null, now, scales);
    const newer = newerThanFlagship(m, byVendor.get(m.vendorId) ?? []);
    return {
      id: m.id,
      continent,
      visual,
      hasSprite: spriteSlugs.has(visual.slug),
      traits: traitMap.get(m.id) ?? [],
      shelf: bookshelfOf(m),
      dust: shelfDustOf(m),
      computer: scales.computer.computerOf(m),
      aptitude: aptitude.rowOf(m),
      persona: personaFor(m, personaCtx),
      anchors: anchorsFor(visual.slug),
      stat: {
        contextWindow: m.contextWindow,
        pricing: m.pricing,
        modalities: m.modalities,
        capabilities: m.capabilities,
        openWeights: m.openWeights,
      },
      releaseDate: m.releaseDate,
      newer: newer ? { slug: newer.slug, name: newer.name, releaseDate: newer.releaseDate } : null,
    };
  };

  const moreByContinent: Record<Continent, RoomCardData[]> = { west: [], east: [] };
  const continents: PlazaContinentView[] = rosters.map((r) => {
    const streets: PlazaStreet[] = TIER_ORDER.map((tier) => ({
      tier,
      cards: r.entries.filter((e) => e.tier === tier).map((e) => toCard(r.continent, e)),
    })).filter((s) => s.cards.length > 0);

    moreByContinent[r.continent] = r.others.map((e) => toCard(r.continent, e));

    return {
      continent: r.continent,
      featuredCount: r.entries.length,
      streets,
      othersCount: r.others.length,
    };
  });

  return {
    rosters,
    continents,
    pruning,
    more: {
      overlaysNeeded,
      pruning,
      byContinent: moreByContinent,
    },
  };
}
