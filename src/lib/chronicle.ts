import { profileFor } from '@/data/vendor-registry';
import { readableOnDark } from '@/lib/color';
import { formatDate } from '@/lib/format';
import { DEFAULT_LANG, type Lang } from '@/lib/i18n';
import type { ModelRecord } from '@/lib/types';

/**
 * 时间线的数据构建与分段。
 *
 * 全站历史+在役模型只会单调递增，如果不设 SSR 上限，几年后时间线 HTML 也会
 * 逼近 B 站 Toy 的 1 MB 上限。这里按整月切分：最新一批（约 400 个模型）直接
 * 写进 SSR HTML 供首屏即看，更早的月份写进 `chronicle-archive.json`，读者滚到
 * 底部或点击按钮时自动接续渲染，样式与上方完全一致。
 */

export const CHRONICLE_SSR_LIMIT = 400;

export interface ChronicleItem {
  id: string;
  slug: string;
  name: string;
  motif: string;
  accentColor: string;
  /** 有综合智力分时用提亮后的厂商色，无分时走暗灰 */
  textColor: string | null;
  title: string;
}

export interface ChronicleMonth {
  key: string;
  year: number;
  month: number;
  items: ChronicleItem[];
}

export interface ChronicleArchiveData {
  busiest: number;
  buckets: ChronicleMonth[];
}

export interface ChronicleSplit {
  busiest: number;
  recent: ChronicleMonth[];
  archive: ChronicleMonth[];
  archiveModels: number;
}

export function splitChronicle(models: ModelRecord[], lang: Lang = DEFAULT_LANG): ChronicleSplit {
  const map = new Map<string, { key: string; year: number; month: number; models: ModelRecord[] }>();
  for (const m of models) {
    if (!m.releaseDate) continue;
    const [y, mo] = m.releaseDate.split('-');
    const key = `${y}-${mo ?? '01'}`;
    const bucket = map.get(key);
    if (bucket) bucket.models.push(m);
    else map.set(key, { key, year: Number(y), month: Number(mo ?? 1), models: [m] });
  }

  const buckets = Array.from(map.values());
  // 新的在上：读者最关心的是当下，往下滚才是回溯历史
  buckets.sort((a, b) => b.key.localeCompare(a.key));

  const busiest = Math.max(...buckets.map((b) => b.models.length), 1);

  const toMonth = (b: { key: string; year: number; month: number; models: ModelRecord[] }): ChronicleMonth => {
    b.models.sort(
      (x, y) => (y.benchmarks.eci ?? -1) - (x.benchmarks.eci ?? -1) || x.id.localeCompare(y.id),
    );
    return {
      key: b.key,
      year: b.year,
      month: b.month,
      items: b.models.map((m) => {
        const profile = profileFor(m.vendorId);
        const scored = m.benchmarks.eci != null;
        return {
          id: m.id,
          slug: m.slug,
          name: m.name,
          motif: profile.motif,
          accentColor: profile.accentColor,
          textColor: scored ? readableOnDark(profile.accentColor, 0.45) : null,
          title: `${profile.nameZh} · ${formatDate(m.releaseDate, m.releaseDatePrecision, lang)}${m.releaseDatePrecision === 'month' ? '（仅精确到月）' : ''}`,
        };
      }),
    };
  };

  const recent: ChronicleMonth[] = [];
  const archive: ChronicleMonth[] = [];
  let count = 0;

  for (const b of buckets) {
    const month = toMonth(b);
    if (recent.length === 0 || count < CHRONICLE_SSR_LIMIT) {
      recent.push(month);
      count += month.items.length;
    } else {
      archive.push(month);
    }
  }

  const archiveModels = archive.reduce((n, b) => n + b.items.length, 0);
  return { busiest, recent, archive, archiveModels };
}
