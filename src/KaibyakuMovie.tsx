import type { CSSProperties } from "react";
import { fmt } from "./game";

/**
 * 饂飩開闢ムービー: the prestige cut-in, a ~10s slideshow of four
 * hand-drawn SVG illustrations (no external images, so the public
 * standalone build plays it identically), crossfading with slow zooms.
 * Plays on every prestige; tap / skip button / Esc to skip.
 *
 *   1. 暗闇に浮かぶ生地のシルエット（粉と水）、鼓動
 *      「粉と水、それだけだった。」
 *   2. 光り始める生地、星屑のように舞う粉
 *      「捏ねて、捏ねて、捏ね尽くして——」
 *   3. 裂けた画面から広がる麺の銀河
 *      「世界は、うどんになった。」
 *   4. 「饂飩開闢」タイトルどーん＋開闢玉のイラスト＋🔮+N個
 *      「さあ、新しい世界を捏ねよう。」
 *
 * Slide/telop keyframes (theme.css, `km-*`) encode the timeline as
 * percentages of `--km-dur`. The App schedules the prestige reset at
 * KAIBYAKU_APPLY_MS (the tear in scene 3), the title vibration at
 * KAIBYAKU_TITLE_MS, and removes the overlay at KAIBYAKU_MOVIE_MS.
 * The SF synth BGM lives in kaibyakuBgm.ts.
 */
export const KAIBYAKU_MOVIE_MS = 10000;
export const KAIBYAKU_APPLY_MS = 5200;
export const KAIBYAKU_TITLE_MS = 7950;
export const KAIBYAKU_MOVIE_REDUCED_MS = 1500;
export const KAIBYAKU_APPLY_REDUCED_MS = 450;

export interface KaibyakuMovieProps {
  /** 開闢玉 gained by this prestige (display value). */
  gain: number;
  /** Which prestige this is (第N回). */
  count: number;
  /** All-knead multiplier after the prestige. */
  multiplier: number;
  /** New prestige title, if this run earned one. */
  title: string | null;
  /** Preview playback from the 開闢 tab: no world is unmade. */
  preview: boolean;
  /** prefers-reduced-motion: static title card instead of the slideshow. */
  reduced: boolean;
  onSkip: () => void;
}

/** Deterministic star/dust fields for the illustrations (SVG coords). */
function scatter(count: number, seed: number, w = 800, h = 1000) {
  return Array.from({ length: count }, (_, i) => ({
    x: ((i * 137.5 + seed * 61.3) % (w - 40)) + 20,
    y: ((i * 211.7 + seed * 97.1) % (h - 40)) + 20,
    r: 1.6 + ((i * 7 + seed) % 4) * 0.9,
    delay: ((i * 13 + seed) % 16) * 0.14,
    color: ["#ffffff", "#ffd34d", "#aee9ff", "#ffc2dd"][(i + seed) % 4] ?? "#ffffff",
  }));
}

/** Four-point sparkle path centered on (x, y). */
function sparklePath(x: number, y: number, s: number): string {
  const q = s * 0.22;
  return `M ${x} ${y - s} Q ${x + q} ${y - q} ${x + s} ${y} Q ${x + q} ${y + q} ${x} ${y + s} Q ${x - q} ${y + q} ${x - s} ${y} Q ${x - q} ${y - q} ${x} ${y - s} Z`;
}

/** The dough mound outline, centered ~(400, 470) in slide coordinates. */
const DOUGH_PATH =
  "M400 248 C524 248 614 352 614 472 C614 602 522 692 400 692 C278 692 186 602 186 472 C186 352 276 248 400 248 Z";

/** Dough face: eyes, smile, cheeks, fold lines, flour dusting. */
function DoughFace({ dim = false }: { dim?: boolean }) {
  const ink = dim ? "#3d3358" : "#4a3421";
  return (
    <g>
      <path d="M262 606 Q400 662 538 606" fill="none" stroke={dim ? "#2c2450" : "#d9b878"} strokeWidth="7" strokeLinecap="round" opacity="0.7" />
      <path d="M286 330 Q400 292 514 330" fill="none" stroke="#ffffff" strokeWidth="16" strokeLinecap="round" opacity={dim ? 0.08 : 0.5} />
      <ellipse cx="300" cy="392" rx="34" ry="19" fill="#ffffff" opacity={dim ? 0.06 : 0.45} transform="rotate(-18 300 392)" />
      <ellipse cx="508" cy="586" rx="28" ry="15" fill="#ffffff" opacity={dim ? 0.05 : 0.38} transform="rotate(14 508 586)" />
      <circle cx="344" cy="470" r="13" fill={ink} />
      <circle cx="456" cy="470" r="13" fill={ink} />
      {!dim && (
        <>
          <circle cx="349" cy="465" r="4.5" fill="#ffffff" />
          <circle cx="461" cy="465" r="4.5" fill="#ffffff" />
        </>
      )}
      <path d="M372 512 Q400 540 428 512" fill="none" stroke={ink} strokeWidth="9" strokeLinecap="round" />
      <ellipse cx="304" cy="508" rx="23" ry="13" fill="#f49bb4" opacity={dim ? 0.14 : 0.75} />
      <ellipse cx="496" cy="508" rx="23" ry="13" fill="#f49bb4" opacity={dim ? 0.14 : 0.75} />
    </g>
  );
}

/** Scene 1: dough silhouette in the dark — flour and water, that was all. */
function Slide1() {
  const stars = scatter(46, 1);
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s1-bg" cx="50%" cy="44%" r="75%">
          <stop offset="0%" stopColor="#1b1440" />
          <stop offset="46%" stopColor="#0d0824" />
          <stop offset="100%" stopColor="#03020a" />
        </radialGradient>
        <radialGradient id="km-s1-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe9bd" stopOpacity="0.16" />
          <stop offset="70%" stopColor="#ffe9bd" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#ffe9bd" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s1-bg)" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} opacity="0.5" />
      ))}
      <circle cx="400" cy="470" r="330" fill="url(#km-s1-halo)" />
      {/* ground shadow */}
      <ellipse cx="400" cy="716" rx="250" ry="34" fill="#000000" opacity="0.55" />
      <g className="km-heart">
        <path d={DOUGH_PATH} fill="#120d2b" stroke="rgba(255,222,168,0.5)" strokeWidth="3" />
        {/* rim light along the upper-left edge */}
        <path d="M252 348 C292 282 348 252 400 248" fill="none" stroke="#ffe9bd" strokeWidth="7" strokeLinecap="round" opacity="0.75" />
        <DoughFace dim />
      </g>
      {/* flour mound (left) and a water droplet (right): the only ingredients */}
      <g opacity="0.85">
        <path d="M96 742 Q150 668 204 742 Z" fill="#e9e2d2" opacity="0.28" />
        <path d="M122 742 Q150 692 178 742 Z" fill="#ffffff" opacity="0.3" />
        <path d="M652 648 C652 648 614 706 614 736 a38 38 0 0 0 76 0 C690 706 652 648 652 648 Z" fill="#7fc8f8" opacity="0.32" />
        <ellipse cx="638" cy="728" rx="9" ry="14" fill="#ffffff" opacity="0.4" transform="rotate(-16 638 728)" />
      </g>
    </svg>
  );
}

/** Scene 2: the dough begins to glow, flour dancing up like stardust. */
function Slide2() {
  const dust = scatter(70, 2);
  const sparks = scatter(16, 5);
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s2-bg" cx="50%" cy="46%" r="78%">
          <stop offset="0%" stopColor="#3a1c6e" />
          <stop offset="48%" stopColor="#1d0f42" />
          <stop offset="100%" stopColor="#08041c" />
        </radialGradient>
        <radialGradient id="km-s2-dough" cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#fffaf0" />
          <stop offset="42%" stopColor="#fdf0d2" />
          <stop offset="70%" stopColor="#f3ddae" />
          <stop offset="100%" stopColor="#dcba7e" />
        </radialGradient>
        <radialGradient id="km-s2-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd34d" stopOpacity="0.5" />
          <stop offset="55%" stopColor="#ff9ecb" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ff9ecb" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s2-bg)" />
      {/* light rays behind the dough */}
      <g opacity="0.16" fill="#ffe9bd">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M400 470 L386 -60 L414 -60 Z" transform={`rotate(${i * 30} 400 470)`} />
        ))}
      </g>
      <circle cx="400" cy="470" r="360" fill="url(#km-s2-glow)" />
      <ellipse cx="400" cy="722" rx="258" ry="34" fill="#000000" opacity="0.4" />
      {/* kneading pressure arcs */}
      <g fill="none" stroke="#ffc2dd" strokeWidth="9" strokeLinecap="round" opacity="0.75">
        <path d="M138 356 Q104 470 138 584" />
        <path d="M662 356 Q696 470 662 584" />
        <path d="M104 396 Q82 470 104 544" opacity="0.55" />
        <path d="M696 396 Q718 470 696 544" opacity="0.55" />
      </g>
      <g className="km-knead">
        <path d={DOUGH_PATH} fill="url(#km-s2-dough)" stroke="#c9a35f" strokeWidth="4" />
        <DoughFace />
      </g>
      {/* flour stardust swirling up */}
      <g className="km-drift">
        {dust.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r + 0.8} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
        ))}
        {sparks.map((s, i) => (
          <path key={`sp-${i}`} d={sparklePath(s.x, s.y, 9 + (i % 4) * 3.5)} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
        ))}
      </g>
    </svg>
  );
}

/** Scene 3: the screen tears open; the noodle galaxy spreads out. */
function Slide3() {
  const stars = scatter(90, 3);
  const crack =
    "M-20 560 L120 512 L236 548 L348 486 L452 528 L566 462 L678 506 L820 442";
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s3-bg" cx="50%" cy="46%" r="80%">
          <stop offset="0%" stopColor="#2a1454" />
          <stop offset="52%" stopColor="#140833" />
          <stop offset="100%" stopColor="#05020f" />
        </radialGradient>
        <radialGradient id="km-s3-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="34%" stopColor="#fff3d6" stopOpacity="0.95" />
          <stop offset="72%" stopColor="#ffb7d9" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#ffb7d9" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="km-s3-planet" cx="36%" cy="30%" r="82%">
          <stop offset="0%" stopColor="#fff6e0" />
          <stop offset="58%" stopColor="#f3ddae" />
          <stop offset="100%" stopColor="#c9a35f" />
        </radialGradient>
        <radialGradient id="km-s3-orb" cx="34%" cy="28%" r="85%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="30%" stopColor="#d9c2ff" />
          <stop offset="68%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#4c1d95" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s3-bg)" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
      ))}
      {/* noodle galaxy: dashed cream rings spiralling out from the core */}
      <g className="km-galaxy-rot" fill="none" strokeLinecap="round">
        <ellipse cx="400" cy="462" rx="118" ry="66" stroke="#fff8e6" strokeWidth="13" strokeDasharray="190 70 120 300" opacity="0.95" transform="rotate(-16 400 462)" />
        <ellipse cx="400" cy="462" rx="196" ry="108" stroke="#fff3d6" strokeWidth="11" strokeDasharray="260 110 170 420" opacity="0.88" transform="rotate(-16 400 462)" />
        <ellipse cx="400" cy="462" rx="282" ry="154" stroke="#ffe9bd" strokeWidth="10" strokeDasharray="330 150 220 560" opacity="0.78" transform="rotate(-16 400 462)" />
        <ellipse cx="400" cy="462" rx="368" ry="202" stroke="#ffd9a0" strokeWidth="9" strokeDasharray="420 200 280 700" opacity="0.62" transform="rotate(-16 400 462)" />
        {/* loose noodle strands flung outward */}
        <path d="M120 300 Q220 240 330 300" stroke="#fff3d6" strokeWidth="9" opacity="0.8" />
        <path d="M470 640 Q590 700 690 628" stroke="#fff3d6" strokeWidth="9" opacity="0.8" />
        <path d="M96 640 Q180 700 282 656" stroke="#ffe9bd" strokeWidth="8" opacity="0.65" />
        <path d="M520 262 Q626 208 706 282" stroke="#ffe9bd" strokeWidth="8" opacity="0.65" />
      </g>
      <circle cx="400" cy="462" r="150" fill="url(#km-s3-core)" />
      {/* dough planet with a noodle ring, top-left */}
      <g>
        <circle cx="148" cy="196" r="56" fill="url(#km-s3-planet)" />
        <path d="M112 176 Q148 160 184 176" fill="none" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" opacity="0.55" />
        <ellipse cx="148" cy="204" rx="102" ry="26" fill="none" stroke="#fff3d6" strokeWidth="10" strokeDasharray="150 60 90 220" strokeLinecap="round" transform="rotate(-14 148 204)" />
      </g>
      {/* an orb drifting bottom-right */}
      <g className="km-bob">
        <circle cx="652" cy="758" r="44" fill="url(#km-s3-orb)" />
        <ellipse cx="636" cy="740" rx="13" ry="8" fill="#ffffff" opacity="0.85" transform="rotate(-24 636 740)" />
        <path d={sparklePath(700, 706, 15)} fill="#ffd34d" className="km-tw" />
      </g>
      {/* the tear itself: jagged crack of light across the screen */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={crack} stroke="#b388ff" strokeWidth="26" opacity="0.4" />
        <path d={crack} stroke="#ffd34d" strokeWidth="13" opacity="0.75" />
        <path d={crack} stroke="#ffffff" strokeWidth="6" />
        <path d="M348 486 L306 414 L338 356" stroke="#ffffff" strokeWidth="4" opacity="0.85" />
        <path d="M566 462 L612 536 L588 602" stroke="#ffffff" strokeWidth="4" opacity="0.85" />
        <path d="M236 548 L196 620" stroke="#ffe9bd" strokeWidth="4" opacity="0.7" />
      </g>
    </svg>
  );
}

/** Scene 4 backdrop: dawn over the new world, illustrated 開闢玉. */
function Slide4() {
  const stars = scatter(40, 4, 800, 520);
  const orbs = [
    { x: 128, y: 300, r: 52, c1: "#ffffff", c2: "#ffc2dd", c3: "#e85d75", c4: "#9d2c4a", d: "0s" },
    { x: 676, y: 262, r: 62, c1: "#ffffff", c2: "#d9c2ff", c3: "#8b5cf6", c4: "#4c1d95", d: "0.35s" },
    { x: 616, y: 560, r: 38, c1: "#ffffff", c2: "#aee9ff", c3: "#38b6e8", c4: "#155e8a", d: "0.7s" },
    { x: 172, y: 588, r: 34, c1: "#ffffff", c2: "#ffe9bd", c3: "#ffb703", c4: "#9a6a00", d: "1.05s" },
    { x: 400, y: 148, r: 30, c1: "#ffffff", c2: "#d9c2ff", c3: "#8b5cf6", c4: "#4c1d95", d: "0.5s" },
  ];
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="km-s4-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#160a33" />
          <stop offset="42%" stopColor="#3a1c6e" />
          <stop offset="68%" stopColor="#8e3a7a" />
          <stop offset="86%" stopColor="#e86a5e" />
          <stop offset="100%" stopColor="#ffb703" />
        </linearGradient>
        <radialGradient id="km-s4-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="36%" stopColor="#ffe9bd" stopOpacity="0.75" />
          <stop offset="72%" stopColor="#ffb7d9" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ffb7d9" stopOpacity="0" />
        </radialGradient>
        {orbs.map((o, i) => (
          <radialGradient key={i} id={`km-s4-orb-${i}`} cx="34%" cy="28%" r="85%">
            <stop offset="0%" stopColor={o.c1} />
            <stop offset="30%" stopColor={o.c2} />
            <stop offset="68%" stopColor={o.c3} />
            <stop offset="100%" stopColor={o.c4} />
          </radialGradient>
        ))}
      </defs>
      <rect width="800" height="1000" fill="url(#km-s4-bg)" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
      ))}
      <circle cx="400" cy="452" r="330" fill="url(#km-s4-sun)" />
      {/* illustrated 開闢玉 floating around the title */}
      {orbs.map((o, i) => (
        <g key={i} className="km-bob" style={{ animationDelay: o.d }}>
          <circle cx={o.x} cy={o.y} r={o.r + 14} fill={o.c3} opacity="0.22" />
          <circle cx={o.x} cy={o.y} r={o.r} fill={`url(#km-s4-orb-${i})`} />
          <ellipse cx={o.x - o.r * 0.36} cy={o.y - o.r * 0.42} rx={o.r * 0.3} ry={o.r * 0.18} fill="#ffffff" opacity="0.9" transform={`rotate(-24 ${o.x - o.r * 0.36} ${o.y - o.r * 0.42})`} />
          <path d={sparklePath(o.x + o.r * 0.95, o.y - o.r * 0.8, 13)} fill="#ffd34d" className="km-tw" style={{ animationDelay: o.d }} />
        </g>
      ))}
      {/* the new continent silhouetted at dawn, noodle rivers glowing */}
      <path d="M0 856 Q140 786 300 838 T620 826 T800 852 V1000 H0 Z" fill="#241040" opacity="0.92" />
      <path d="M0 918 Q180 862 380 906 T800 900 V1000 H0 Z" fill="#150826" />
      <g fill="none" stroke="#fff3d6" strokeLinecap="round" opacity="0.9">
        <path d="M120 1000 Q170 940 140 896 Q118 862 190 848" strokeWidth="13" />
        <path d="M660 1000 Q616 946 650 902 Q676 868 606 852" strokeWidth="13" />
        <path d="M400 1000 Q428 956 404 920" stroke="#ffe9bd" strokeWidth="10" opacity="0.8" />
      </g>
    </svg>
  );
}

export function KaibyakuMovie(props: KaibyakuMovieProps) {
  const { gain, count, multiplier, title, preview, reduced, onSkip } = props;
  const durationMs = reduced ? KAIBYAKU_MOVIE_REDUCED_MS : KAIBYAKU_MOVIE_MS;

  const subtitle = (
    <>
      <p className="text-2xl font-black tabular-nums text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] sm:text-3xl">
        🔮 開闢玉 +{fmt(gain)}個
      </p>
      <p className="mt-1 text-lg font-black tabular-nums text-white/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
        全こね <span className="rainbow-text">×{multiplier.toFixed(2)}</span>（永久）
      </p>
      {title && (
        <p className="mt-2 text-base font-black text-[#ffd34d] drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
          称号「{title}」を授かった
        </p>
      )}
      <p className="mt-3 text-base font-bold tracking-[0.3em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] sm:text-lg">
        さあ、新しい世界を捏ねよう。
      </p>
      {preview && <p className="mt-2 text-xs font-bold text-white/60">（プレビュー再生）</p>}
    </>
  );

  const skipButton = (
    <button
      type="button"
      autoFocus
      onClick={(e) => {
        e.stopPropagation();
        onSkip();
      }}
      aria-label="開闢ムービーをスキップ"
      className="km-skip absolute bottom-[calc(9dvh+14px)] right-4 z-50 rounded-full border border-white/50 bg-black/45 px-4 py-2 text-sm font-black text-white backdrop-blur transition-transform active:scale-95"
    >
      スキップ ▸▸
    </button>
  );

  if (reduced) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="饂飩開闢ムービー"
        onClick={onSkip}
        className="km-overlay fixed inset-0 z-50 overflow-hidden bg-[#0b0620]"
        style={{ "--km-dur": `${durationMs / 1000}s` } as CSSProperties}
      >
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[9dvh] bg-black" />
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[9dvh] bg-black" />
        <div className="absolute inset-x-0 top-[46%] -translate-y-1/2 px-4 text-center">
          <p className="font-black tracking-[0.4em] text-white/80">― 第{count}回 ―</p>
          <h2 className="rainbow-text mt-2 text-6xl font-black tracking-[0.08em] sm:text-7xl">
            饂飩開闢
          </h2>
          <div className="mt-5">{subtitle}</div>
        </div>
        {skipButton}
      </div>
    );
  }

  const telop =
    "pointer-events-none absolute inset-x-0 bottom-[15dvh] z-[20] px-6 text-center font-bold text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="饂飩開闢ムービー"
      onClick={onSkip}
      className="km-overlay fixed inset-0 z-50 cursor-pointer overflow-hidden bg-[#070313]"
      style={{ "--km-dur": `${durationMs / 1000}s` } as CSSProperties}
    >
      {/* Four illustrated slides, crossfading with slow zooms */}
      <div aria-hidden="true" className="km-slide1 absolute inset-0">
        <Slide1 />
      </div>
      <div aria-hidden="true" className="km-slide2 absolute inset-0">
        <Slide2 />
      </div>
      <div aria-hidden="true" className="km-slide3 absolute inset-0">
        <Slide3 />
      </div>
      <div aria-hidden="true" className="km-slide4 absolute inset-0">
        <Slide4 />
      </div>

      {/* Sunburst behind the title slam */}
      <div aria-hidden="true" className="km-rays absolute left-1/2 top-[46%] z-[5] aspect-square w-[min(170vw,980px)] rounded-full" />

      {/* Title slam (scene 4) */}
      <div className="pointer-events-none absolute inset-x-0 top-[46%] z-[25] -translate-y-1/2 px-4 text-center">
        <p className="km-sub font-black tracking-[0.4em] text-white/85 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
          ― 第{count}回 ―
        </p>
        <h2 className="km-title mt-1 text-[clamp(64px,19vw,132px)] font-black leading-none tracking-[0.06em]">
          <span className="rainbow-text">饂飩開闢</span>
        </h2>
        <div className="km-sub mt-5">{subtitle}</div>
      </div>

      {/* Telops, one per slide */}
      <p aria-hidden="true" className={`km-cap1 ${telop} text-lg tracking-[0.35em] sm:text-xl`}>
        粉と水、それだけだった。
      </p>
      <p aria-hidden="true" className={`km-cap2 ${telop} text-lg tracking-[0.3em] sm:text-xl`}>
        捏ねて、捏ねて、捏ね尽くして——
      </p>
      <p aria-hidden="true" className={`km-cap3 ${telop} text-xl font-black tracking-[0.3em] sm:text-2xl`}>
        世界は、うどんになった。
      </p>

      {/* Flash at the tear (prestige applies here) */}
      <div aria-hidden="true" className="km-flash pointer-events-none absolute inset-0 z-[30]" />

      {/* Letterbox bars */}
      <div aria-hidden="true" className="km-bar-top absolute inset-x-0 top-0 z-[40] h-[9dvh] bg-black" />
      <div aria-hidden="true" className="km-bar-bottom absolute inset-x-0 bottom-0 z-[40] h-[9dvh] bg-black" />

      {/* Playback progress */}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 z-[50] h-[3px] bg-white/15">
        <div className="km-progress h-full bg-gradient-to-r from-[#ff7ac8] via-[#ffd34d] to-[#4cc9f0]" />
      </div>

      {skipButton}
    </div>
  );
}
