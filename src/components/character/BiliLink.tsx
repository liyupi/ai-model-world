'use client';

import type { ReactNode } from 'react';

/**
 * 指向 B 站站内页面（视频 / UP 主空间 / 搜索）的链接。
 *
 * 作为 B 站 Toy 运行时，不能直接把 WebView 导航到站内网页——那样会把用户从 Toy 里顶出去，
 * 且 2026-12 平台公告明确要求视频、UP 主空间等站内跳转走 Toy SDK 的 `toy.navigate`。
 * SDK 要求由用户手势触发，点击正好满足。
 *
 * 不在 Toy 里（普通网页、Vercel / EdgeOne）时就是标准的 `<a target="_blank">`；
 * SDK 没加载或调用抛错时也无缝退回普通打开，不影响已有体验。
 */

export type BiliNavType = 'video' | 'space' | 'search';

interface ToyBridge {
  navigate?: (req: { type: BiliNavType; id: string; extra?: Record<string, string> }) => Promise<void>;
}

function hrefOf(type: BiliNavType, id: string): string {
  if (type === 'video') return `https://www.bilibili.com/video/${id}`;
  if (type === 'space') return `https://space.bilibili.com/${id}`;
  return `https://search.bilibili.com/all?keyword=${encodeURIComponent(id)}`;
}

export function BiliNavLink({
  type,
  id,
  className,
  title,
  children,
}: {
  type: BiliNavType;
  id: string;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  const href = hrefOf(type, id);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      className={className}
      onClick={(e) => {
        const toy = (window as unknown as { toy?: ToyBridge }).toy;
        if (!toy?.navigate) return;
        e.preventDefault();
        void toy.navigate({ type, id, extra: { from: 'ai-model-world' } }).catch(() => {
          window.open(href, '_blank', 'noopener');
        });
      }}
    >
      {children}
    </a>
  );
}

/** 保持既有调用点兼容：指向 B 站视频页的快捷封装 */
export function BiliLink({
  bvid,
  className,
  title,
  children,
}: {
  bvid: string;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <BiliNavLink type="video" id={bvid} className={className} title={title}>
      {children}
    </BiliNavLink>
  );
}
