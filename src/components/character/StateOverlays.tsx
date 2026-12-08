import type { CharacterVisual } from '@/lib/derive';
import { FRAME_SIZE, type SpriteAnchors } from '@/lib/sprite-anchors';

/**
 * 角色的状态叠加层。
 *
 * 这些东西**不烘焙进精灵图**，而是每次渲染时按当下的数据现画：
 * 皇冠、思考光环、新生闪光、雾化斗篷、幽灵态。
 *
 * 理由是它们随时间和排名变化，而精灵图只该记录「这个模型是什么」。
 * 分开之后，某个模型掉出前十，下一次构建它头上的冠冕当场就没了，
 * 不需要重新合成任何一张 PNG。素材因此是真正可自由组合的。
 *
 * 位置全部来自合成管线实测的 `anchors`，不是拍脑袋的百分比——
 * 头顶高度会随体型、发型体积、有没有戴耳机而变，实测 Qwen3.8 Max 的颅骨顶
 * 比 Claude Fable 5 低 3 像素，硬编码一定会有角色戴歪。
 */

/** 把 64 像素画布内的坐标换算成相对显示盒的百分比，保留两位小数避免长浮点尾数 */
const pct = (v: number) => `${Math.round(((v / FRAME_SIZE) * 100) * 100) / 100}%`;

function Crown({
  kind,
  skull,
}: {
  kind: NonNullable<CharacterVisual['crown']>;
  skull: SpriteAnchors['skull'];
}) {
  const palette = {
    gold: { base: '#f5d76e', lit: '#fff3b8', dark: '#a8801f', gem: '#ef476f' },
    laurel: { base: '#a9dc76', lit: '#d8f5bb', dark: '#5c8a3c', gem: '#f5d76e' },
    silver: { base: '#d8dde8', lit: '#ffffff', dark: '#8a93a6', gem: '#68c7f0' },
  }[kind];

  // 榜首的冠冕更高、多两颗宝石，让第一名一眼可辨
  const tall = kind === 'gold';
  // 略宽于颅骨，像真的扣在头上而不是悬着
  const width = skull.width * 1.18;
  const height = width * 0.6;
  const basePath = tall
    ? 'M1 3h3v5h-3zM8 0h4v8h-4zM16 3h3v5h-3zM1 8h18v3h-18z'
    : 'M1 5h3v3h-3zM8 3h4v5h-4zM16 5h3v3h-3zM1 8h18v3h-18z';
  const litPath = tall
    ? 'M1 3h3v1h-3zM8 0h4v1h-4zM16 3h3v1h-3zM1 8h18v1h-18z'
    : 'M1 5h3v1h-3zM8 3h4v1h-4zM16 5h3v1h-3zM1 8h18v1h-18z';

  return (
    <svg
      viewBox="0 0 20 12"
      shapeRendering="crispEdges"
      className="pointer-events-none absolute"
      style={{
        left: pct(skull.x + skull.width / 2 - width / 2),
        // 冠带压在颅骨顶端往下一点，避免看起来是飘着的
        top: pct(skull.y - height + 2),
        width: pct(width),
      }}
      aria-hidden
    >
      <path d={basePath} fill={palette.base} />
      <path d={litPath} fill={palette.lit} />
      <path d="M1 11h18v1h-18z" fill={palette.dark} />
      <path d="M9 9h2v2h-2z" fill={palette.gem} />
      {tall && <path d="M4 9h2v2h-2zM14 9h2v2h-2z" fill={palette.gem} opacity={0.7} />}
    </svg>
  );
}

const HALO_PATHS: Record<1 | 2 | 3, Array<{ op: number; d: string }>> = {
  1: [
    { op: 0.9, d: 'M4 8h20v1h-20z' },
    { op: 0.45, d: 'M2 8h2v1h-2zM24 8h2v1h-2z' },
  ],
  2: [
    { op: 0.9, d: 'M4 8h20v1h-20z' },
    { op: 0.7, d: 'M8 5.4h12v1h-12z' },
    { op: 0.45, d: 'M2 8h2v1h-2zM24 8h2v1h-2z' },
    { op: 0.35, d: 'M6 5.4h2v1h-2zM20 5.4h2v1h-2z' },
  ],
  3: [
    { op: 0.9, d: 'M4 8h20v1h-20z' },
    { op: 0.7, d: 'M8 5.4h12v1h-12z' },
    { op: 0.5, d: 'M12 2.8h4v1h-4z' },
    { op: 0.45, d: 'M2 8h2v1h-2zM24 8h2v1h-2z' },
    { op: 0.35, d: 'M6 5.4h2v1h-2zM20 5.4h2v1h-2z' },
    { op: 0.25, d: 'M10 2.8h2v1h-2zM16 2.8h2v1h-2z' },
  ],
};

/** 思考光环，层数就是推理档位。悬在头发顶端之上，同心环向外扩散。 */
function Halo({ layers, head }: { layers: 1 | 2 | 3; head: SpriteAnchors['head'] }) {
  const width = head.width * 1.25;
  const height = 3 + layers * 2.6;

  return (
    <div
      className="pointer-events-none absolute"
      style={{
        left: pct(head.x + head.width / 2 - width / 2),
        top: pct(head.y - height - 1),
        width: pct(width),
      }}
      aria-hidden
    >
      <svg viewBox="0 0 28 10" shapeRendering="crispEdges" className="anim-halo w-full">
        {HALO_PATHS[layers].map((p, i) => (
          <path key={i} d={p.d} fill="#9fd8f5" opacity={p.op} />
        ))}
      </svg>
    </div>
  );
}

/** 新生闪光：竖臂长的四芒星，绕着人身错开相位地眨 */
function Sparkles({ body }: { body: SpriteAnchors['body'] }) {
  const stars = [
    { x: body.x - 5, y: body.y + body.height * 0.18, size: 7, delay: undefined },
    { x: body.x + body.width + 1, y: body.y + body.height * 0.34, size: 6, delay: '0.9s' },
    { x: body.x + body.width - 3, y: body.y - 2, size: 5, delay: '1.7s' },
  ];
  return (
    <>
      {stars.map((s, i) => (
        <span
          key={i}
          className="sparkle-star anim-twinkle"
          style={{
            left: pct(s.x),
            top: pct(s.y),
            width: pct(s.size),
            animationDelay: s.delay,
          }}
          aria-hidden
        />
      ))}
    </>
  );
}

/** 参数量完全未公开时从脚下升起的雾。这是诚实标注，不是装饰。 */
function Fog({ body }: { body: SpriteAnchors['body'] }) {
  const bottom = body.y + body.height;
  const height = body.height * 0.55;
  return (
    <div
      className="overlay-fog"
      style={{
        left: pct(body.x - 3),
        width: pct(body.width + 6),
        top: pct(bottom - height),
        height: pct(height),
      }}
      aria-hidden
    />
  );
}

/**
 * 叠加层总成。只在精灵图未烘焙状态层时渲染，
 * 由 manifest 的 `overlaysBaked` 决定，避免画出双份皇冠。
 */
export function StateOverlays({
  visual,
  anchors,
  hideFog = false,
}: {
  visual: CharacterVisual;
  anchors: SpriteAnchors;
  /**
   * 广场上七成以上的角色都披着雾时，这层雾就不再是标注而是默认皮肤了。
   * 由 buildVisualPruning 自校准判定，详情页不受影响。
   */
  hideFog?: boolean;
}) {
  const halo = visual.signs.halo;
  return (
    <>
      {visual.size.opaque && !hideFog && <Fog body={anchors.body} />}
      {halo > 0 && <Halo layers={halo as 1 | 2 | 3} head={anchors.head} />}
      {visual.crown && <Crown kind={visual.crown} skull={anchors.skull} />}
      {visual.stage === 'newborn' && <Sparkles body={anchors.body} />}
    </>
  );
}
