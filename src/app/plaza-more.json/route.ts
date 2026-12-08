import { loadSnapshot } from '@/lib/snapshot';
import { listSpriteSlugs, spriteOverlaysBaked } from '@/lib/sprites-available';
import { preparePlaza } from '@/lib/plaza-server';

/**
 * 首页折叠区（「其他 N 家厂商」）的数据文件。
 *
 * 静态导出时落成站点根下的 `plaza-more.json`，只有读者点开折叠区才去拉。
 * 上游收录的社区微调者与长尾厂商只增不减，此前这批默认看不见的屋子占了
 * 首页一半 HTML 体积并撑破了 B 站 Toy 1 MB 上限；外置之后，首页 HTML 体积
 * 与长尾厂商数量彻底脱钩。
 */
export const dynamic = 'force-static';

export function GET() {
  const snapshot = loadSnapshot();
  const spriteSlugs = listSpriteSlugs();
  const prepared = preparePlaza(snapshot, spriteSlugs, !spriteOverlaysBaked());
  return Response.json(prepared.more);
}
