'use client';

import { useEffect } from 'react';

interface ToySafeAreaInsets {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

interface ToyContainerState {
  safeArea?: ToySafeAreaInsets;
}

interface ToyContainerBridge {
  getContainerState?: () => Promise<ToyContainerState>;
  onContainerChange?: (listener: (state: ToyContainerState) => void) => () => void;
}

function px(value: number | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? `${Math.round(value)}px`
    : '0px';
}

function applySafeArea(area: ToySafeAreaInsets | undefined): void {
  if (!area) return;
  const root = document.documentElement.style;
  root.setProperty('--toy-safe-top', px(area.top));
  root.setProperty('--toy-safe-right', px(area.right));
  root.setProperty('--toy-safe-bottom', px(area.bottom));
  root.setProperty('--toy-safe-left', px(area.left));
}

/**
 * B 站 Toy 新版详情页安全区适配（2026-12 起 App 内全屏沉浸展示）。
 *
 * 仅在 B 站 App 宿主页加载了 `toy-sdk.js` 并提供 `getContainerState` 时生效：
 * 把 SDK 返回的 CSS px 安全区写入根级 CSS 变量（`--toy-safe-*`），
 * 顶部天空与底部页脚顺势延伸到系统栏/胶囊/底部互动条背后并给前景内容留白。
 * 普通浏览器与非 Toy 部署下这些变量恒为 `0px`，渲染结果逐像素不变。
 */
export function ToySafeArea() {
  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    const bind = (): boolean => {
      const toy = (window as unknown as { toy?: ToyContainerBridge }).toy;
      if (!toy?.getContainerState) return false;
      void toy
        .getContainerState()
        .then((state) => {
          if (!disposed) applySafeArea(state?.safeArea);
        })
        .catch(() => {
          // Web 端会 reject unsupported，静默忽略
        });
      if (toy.onContainerChange) {
        try {
          unsubscribe = toy.onContainerChange((next) => {
            if (!disposed) applySafeArea(next?.safeArea);
          });
        } catch {
          // Web 端同步抛错，静默忽略
        }
      }
      return true;
    };

    if (!bind()) {
      const sdkScript = document.querySelector<HTMLScriptElement>('script[src*="toy-sdk.js"]');
      const onLoad = () => {
        if (!disposed) bind();
      };
      sdkScript?.addEventListener('load', onLoad, { once: true });
      return () => {
        disposed = true;
        sdkScript?.removeEventListener('load', onLoad);
        unsubscribe?.();
      };
    }

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, []);

  return null;
}
