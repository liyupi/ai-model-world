import { loadSnapshot } from '@/lib/snapshot';
import { splitChronicle, type ChronicleArchiveData } from '@/lib/chronicle';

/**
 * 时间线较早历史月份的静态数据文件。
 *
 * 静态导出时落成站点根下的 `chronicle-archive.json`，读者滚到时间线底部时自动拉取。
 * 把历史归档从首屏 HTML 拆出之后，无论全站未来累积多少千个模型，
 * `chronicle/index.html` 的体积都会封顶在安全水位以内。
 */
export const dynamic = 'force-static';

export function GET() {
  const { busiest, archive } = splitChronicle(loadSnapshot().models);
  const payload: ChronicleArchiveData = { busiest, buckets: archive };
  return Response.json(payload);
}
