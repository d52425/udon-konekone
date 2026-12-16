import type { CSSProperties } from "react";
import { fmt } from "./game";

/**
 * 饂飩開闢ムービー: the prestige cut-in, a 30s slideshow of nine
 * hand-drawn SVG illustrations (no external images, so the public
 * standalone build plays it identically), crossfading with slow zooms.
 * Plays in full on every prestige; tap / skip button / Esc to skip.
 *
 *   1.  0.0s 暗闇に浮かぶ生地のシルエット（粉と水）、鼓動
 *       「粉と水、それだけだった。」
 *   2.  3.3s 巨大な手が捏ねる生地、舞う打ち粉
 *       「捏ねて、捏ねて、」
 *   3.  6.6s 光のひび割れとともに目覚める生地
 *       「生地は、目覚めた。」
 *   4.  9.9s 粉が星屑となって渦巻き空へ
 *       「粉は星屑となり、空へ舞い上がった。」
 *   5. 13.2s 月明かりの下、大地を巡る麺の川
 *       「麺は川となり、大地を巡った。」
 *   6. 16.5s 海に浮かぶうどん大陸
 *       「やがて、うどん大陸が生まれた。」
 *   7. 19.5s 麺の輪をまとううどんの星
 *       「大陸は星となり、星は宇宙へ——」
 *   8. 22.5s 裂けた画面から広がる麺の銀河（裂け目で世界が入れ替わる）
 *       「世界は、うどんになった。」
 *   9. 25.5s 夜明け、「饂飩開闢」タイトルどーん＋開闢玉＋🔮+N個
 *       「さあ、新しい世界を捏ねよう。」
 *
 * Scene/telop timing rides inline `--km-at` / `--km-scene-dur` vars
 * into shared keyframes (theme.css, `km-*`); `--km-dur` is the whole
 * movie. The App schedules the prestige reset at KAIBYAKU_APPLY_MS
 * (the tear flash in scene 8), the title vibration at
 * KAIBYAKU_TITLE_MS, and removes the overlay at KAIBYAKU_MOVIE_MS.
 * The SF synth BGM lives in kaibyakuBgm.ts.
 */
export const KAIBYAKU_MOVIE_MS = 30000;
export const KAIBYAKU_APPLY_MS = 22900;
export const KAIBYAKU_TITLE_MS = 26150;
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

/** Scene start/length in seconds; lengths sum to the 30s movie. */
const SCENE_TIMING = [
  { at: 0, len: 3.3 },
  { at: 3.3, len: 3.3 },
  { at: 6.6, len: 3.3 },
  { at: 9.9, len: 3.3 },
  { at: 13.2, len: 3.3 },
  { at: 16.5, len: 3.0 },
  { at: 19.5, len: 3.0 },
  { at: 22.5, len: 3.0 },
  { at: 25.5, len: 4.5 },
] as const;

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

/** One giant kneading hand, palm down, fingers pointing down (+y). */
function KneadHand() {
  const fingers = [
    { x: -92, y: 34, h: 128, rot: 7 },
    { x: -34, y: 48, h: 152, rot: 2 },
    { x: 26, y: 46, h: 142, rot: -3 },
    { x: 82, y: 30, h: 112, rot: -9 },
  ];
  return (
    <g>
      {/* forearm + sleeve cuff */}
      <rect x="-78" y="-300" width="156" height="250" rx="60" fill="url(#km-s2-skin)" stroke="#b97a4e" strokeWidth="3" />
      <rect x="-92" y="-300" width="184" height="86" rx="26" fill="#2c3e70" stroke="#1c2a4e" strokeWidth="3" />
      <rect x="-92" y="-232" width="184" height="16" fill="#f3e7d3" opacity="0.9" />
      {/* palm */}
      <ellipse cx="0" cy="6" rx="112" ry="94" fill="url(#km-s2-skin)" stroke="#b97a4e" strokeWidth="3" />
      {/* thumb */}
      <g transform="rotate(42 104 44)">
        <rect x="82" y="6" width="46" height="118" rx="23" fill="url(#km-s2-skin)" stroke="#b97a4e" strokeWidth="3" />
        <ellipse cx="105" cy="106" rx="13" ry="17" fill="#fbe3d3" opacity="0.9" />
      </g>
      {/* fingers */}
      {fingers.map((f, i) => (
        <g key={i} transform={`rotate(${f.rot} ${f.x + 22} ${f.y})`}>
          <rect x={f.x} y={f.y} width="46" height={f.h} rx="23" fill="url(#km-s2-skin)" stroke="#b97a4e" strokeWidth="3" />
          <ellipse cx={f.x + 23} cy={f.y + f.h - 20} rx="13" ry="17" fill="#fbe3d3" opacity="0.9" />
          <path d={`M ${f.x + 8} ${f.y + f.h * 0.45} Q ${f.x + 23} ${f.y + f.h * 0.45 + 7} ${f.x + 38} ${f.y + f.h * 0.45}`} fill="none" stroke="#c98a5c" strokeWidth="3.5" strokeLinecap="round" opacity="0.7" />
        </g>
      ))}
      {/* knuckle shading */}
      <path d="M-78 -34 Q0 -66 78 -34" fill="none" stroke="#c98a5c" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
    </g>
  );
}

/** Scene 2: giant hands knead the dough on a wooden board, flour flying. */
function Slide2() {
  const dust = scatter(42, 7, 800, 640);
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s2-bg" cx="50%" cy="38%" r="80%">
          <stop offset="0%" stopColor="#4a2a52" />
          <stop offset="52%" stopColor="#241040" />
          <stop offset="100%" stopColor="#0b0620" />
        </radialGradient>
        <radialGradient id="km-s2-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffcf87" stopOpacity="0.42" />
          <stop offset="60%" stopColor="#ff9ecb" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#ff9ecb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="km-s2-skin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8d3ac" />
          <stop offset="100%" stopColor="#e8a878" />
        </linearGradient>
        <radialGradient id="km-s2-dough" cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#fffaf0" />
          <stop offset="45%" stopColor="#fdf0d2" />
          <stop offset="75%" stopColor="#f3ddae" />
          <stop offset="100%" stopColor="#dcba7e" />
        </radialGradient>
        <linearGradient id="km-s2-board" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a9743f" />
          <stop offset="100%" stopColor="#6e4423" />
        </linearGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s2-bg)" />
      <circle cx="400" cy="470" r="380" fill="url(#km-s2-glow)" />
      {/* wooden board */}
      <rect x="0" y="688" width="800" height="312" fill="url(#km-s2-board)" />
      <g stroke="#59371c" strokeWidth="5" opacity="0.65">
        <path d="M0 762 H800" />
        <path d="M0 842 H800" />
        <path d="M0 924 H800" />
      </g>
      <g fill="none" stroke="#8a5a30" strokeWidth="4" opacity="0.55">
        <path d="M40 724 Q240 712 460 724 T780 720" />
        <path d="M20 802 Q300 790 560 802 T790 798" />
        <path d="M60 884 Q320 872 600 884" />
      </g>
      {/* scattered flour on the board */}
      <g fill="#ffffff">
        <ellipse cx="150" cy="726" rx="86" ry="15" opacity="0.4" />
        <ellipse cx="664" cy="738" rx="96" ry="16" opacity="0.36" />
        <ellipse cx="402" cy="712" rx="180" ry="17" opacity="0.3" />
      </g>
      <ellipse cx="400" cy="714" rx="262" ry="30" fill="#000000" opacity="0.35" />
      {/* the dough, squashing under the hands */}
      <g className="km-knead">
        <path d={DOUGH_PATH} fill="url(#km-s2-dough)" stroke="#c9a35f" strokeWidth="4" />
        <DoughFace />
      </g>
      {/* flour puffs bursting sideways with each press */}
      <g fill="#ffffff">
        <circle cx="168" cy="560" r="26" opacity="0.5" className="km-tw" />
        <circle cx="128" cy="612" r="18" opacity="0.42" className="km-tw" style={{ animationDelay: "0.4s" }} />
        <circle cx="638" cy="552" r="24" opacity="0.5" className="km-tw" style={{ animationDelay: "0.2s" }} />
        <circle cx="680" cy="616" r="16" opacity="0.42" className="km-tw" style={{ animationDelay: "0.6s" }} />
        {dust.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y + 60} r={s.r + 0.6} fill="#fff6e6" className="km-tw" style={{ animationDelay: `${s.delay}s` }} opacity="0.75" />
        ))}
      </g>
      {/* pressure arcs */}
      <g fill="none" stroke="#ffc2dd" strokeWidth="8" strokeLinecap="round" opacity="0.65">
        <path d="M120 380 Q88 490 124 600" />
        <path d="M680 380 Q712 490 676 600" />
      </g>
      {/* giant hands pressing in from above */}
      <g transform="translate(222 196) rotate(23)">
        <g className="km-press">
          <KneadHand />
        </g>
      </g>
      <g transform="translate(578 196) scale(-1 1) rotate(23)">
        <g className="km-press" style={{ animationDelay: "0.41s" }}>
          <KneadHand />
        </g>
      </g>
    </svg>
  );
}

/** Scene 3: the dough awakens — cracks of light, glowing eyes. */
function Slide3() {
  const sparks = scatter(20, 11);
  const cracks = [
    "M400 250 L378 330 L420 392 L392 452",
    "M252 356 L330 402 L318 478 L376 528",
    "M552 348 L478 404 L496 482 L438 534",
    "M330 640 L392 576 L452 622",
  ];
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s3-bg" cx="50%" cy="46%" r="80%">
          <stop offset="0%" stopColor="#3a1c6e" />
          <stop offset="52%" stopColor="#180b3a" />
          <stop offset="100%" stopColor="#05020f" />
        </radialGradient>
        <radialGradient id="km-s3-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd34d" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#ff9ecb" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#ff9ecb" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="km-s3-dough" cx="38%" cy="28%" r="82%">
          <stop offset="0%" stopColor="#fffdf4" />
          <stop offset="42%" stopColor="#fdf0d2" />
          <stop offset="72%" stopColor="#f0d69c" />
          <stop offset="100%" stopColor="#cfa860" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s3-bg)" />
      {/* light beams radiating from the awakening dough */}
      <g opacity="0.14" fill="#ffe9bd">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M400 470 L380 -80 L420 -80 Z" transform={`rotate(${i * 30 + 12} 400 470)`} />
        ))}
      </g>
      <circle cx="400" cy="470" r="390" fill="url(#km-s3-glow)" />
      <ellipse cx="400" cy="742" rx="280" ry="34" fill="#000000" opacity="0.42" />
      <g transform="translate(-80 -94) scale(1.2)">
        <g className="km-heart">
          <path d={DOUGH_PATH} fill="url(#km-s3-dough)" stroke="#c9a35f" strokeWidth="4" />
          <path d="M262 606 Q400 662 538 606" fill="none" stroke="#d9b878" strokeWidth="7" strokeLinecap="round" opacity="0.7" />
          <ellipse cx="300" cy="392" rx="34" ry="19" fill="#ffffff" opacity="0.45" transform="rotate(-18 300 392)" />
          {/* cracks of light spreading over the surface */}
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {cracks.map((d, i) => (
              <g key={i}>
                <path d={d} stroke="#ffb703" strokeWidth="13" opacity="0.45" className="km-tw" style={{ animationDelay: `${i * 0.3}s` }} />
                <path d={d} stroke="#fff3d6" strokeWidth="5" />
              </g>
            ))}
          </g>
          {/* glowing awakened eyes */}
          <g>
            <circle cx="344" cy="470" r="34" fill="#ffd34d" opacity="0.4" className="km-tw" />
            <circle cx="456" cy="470" r="34" fill="#ffd34d" opacity="0.4" className="km-tw" style={{ animationDelay: "0.5s" }} />
            <circle cx="344" cy="470" r="17" fill="#ffb703" />
            <circle cx="456" cy="470" r="17" fill="#ffb703" />
            <circle cx="344" cy="470" r="8" fill="#ffffff" />
            <circle cx="456" cy="470" r="8" fill="#ffffff" />
          </g>
          <path d="M368 514 Q400 546 432 514" fill="none" stroke="#4a3421" strokeWidth="9" strokeLinecap="round" />
          <ellipse cx="300" cy="510" rx="24" ry="13" fill="#f49bb4" opacity="0.8" />
          <ellipse cx="500" cy="510" rx="24" ry="13" fill="#f49bb4" opacity="0.8" />
        </g>
      </g>
      {sparks.map((s, i) => (
        <path key={i} d={sparklePath(s.x, s.y, 10 + (i % 4) * 4)} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
      ))}
    </svg>
  );
}

/** Scene 4: flour becomes stardust, spiralling up into the sky. */
function Slide4() {
  const dust = scatter(56, 2);
  const sparks = scatter(16, 5);
  const spiral = Array.from({ length: 64 }, (_, i) => {
    const angle = i * 0.52;
    const radius = 34 + i * 3.4;
    return {
      x: 400 + Math.cos(angle) * radius,
      y: 452 - i * 6.8 + Math.sin(angle) * radius * 0.32,
      r: 5.2 - i * 0.045,
      color: ["#ffffff", "#ffd34d", "#ffc2dd", "#aee9ff"][i % 4] ?? "#ffffff",
      delay: (i % 12) * 0.16,
    };
  });
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s4-bg" cx="50%" cy="46%" r="78%">
          <stop offset="0%" stopColor="#3a1c6e" />
          <stop offset="48%" stopColor="#1d0f42" />
          <stop offset="100%" stopColor="#08041c" />
        </radialGradient>
        <radialGradient id="km-s4-dough" cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#fffaf0" />
          <stop offset="42%" stopColor="#fdf0d2" />
          <stop offset="70%" stopColor="#f3ddae" />
          <stop offset="100%" stopColor="#dcba7e" />
        </radialGradient>
        <radialGradient id="km-s4-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd34d" stopOpacity="0.5" />
          <stop offset="55%" stopColor="#ff9ecb" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#ff9ecb" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s4-bg)" />
      <circle cx="400" cy="520" r="360" fill="url(#km-s4-glow)" />
      <ellipse cx="400" cy="752" rx="248" ry="32" fill="#000000" opacity="0.4" />
      <g transform="translate(40 56) scale(0.9)">
        <g className="km-knead">
          <path d={DOUGH_PATH} fill="url(#km-s4-dough)" stroke="#c9a35f" strokeWidth="4" />
          <DoughFace />
        </g>
      </g>
      {/* stardust spiral rising from the dough */}
      <g className="km-drift">
        {spiral.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={Math.max(s.r, 1.6)} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
        ))}
        {dust.map((s, i) => (
          <circle key={`d-${i}`} cx={s.x} cy={s.y} r={s.r + 0.8} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} opacity="0.8" />
        ))}
        {sparks.map((s, i) => (
          <path key={`sp-${i}`} d={sparklePath(s.x, s.y, 9 + (i % 4) * 3.5)} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
        ))}
      </g>
    </svg>
  );
}

/** Scene 5: noodle rivers wind through the moonlit land. */
function Slide5() {
  const stars = scatter(52, 13, 800, 560);
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="km-s5-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0d1b3e" />
          <stop offset="55%" stopColor="#241040" />
          <stop offset="100%" stopColor="#3a1c4e" />
        </linearGradient>
        <radialGradient id="km-s5-moon" cx="38%" cy="32%" r="80%">
          <stop offset="0%" stopColor="#fffdf4" />
          <stop offset="60%" stopColor="#fdf0d2" />
          <stop offset="100%" stopColor="#e3c88f" />
        </radialGradient>
        <linearGradient id="km-s5-river" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff3d6" />
          <stop offset="100%" stopColor="#f0d69c" />
        </linearGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s5-bg)" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} opacity="0.85" />
      ))}
      {/* dough moon with a sleepy face */}
      <circle cx="624" cy="178" r="118" fill="#ffe9bd" opacity="0.16" />
      <circle cx="624" cy="178" r="72" fill="url(#km-s5-moon)" />
      <path d="M588 172 Q600 182 612 172" fill="none" stroke="#8a6a35" strokeWidth="5" strokeLinecap="round" />
      <path d="M636 172 Q648 182 660 172" fill="none" stroke="#8a6a35" strokeWidth="5" strokeLinecap="round" />
      <path d="M612 202 Q624 212 636 202" fill="none" stroke="#8a6a35" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="582" cy="196" rx="12" ry="7" fill="#f49bb4" opacity="0.65" />
      <ellipse cx="666" cy="196" rx="12" ry="7" fill="#f49bb4" opacity="0.65" />
      {/* layered hills */}
      <path d="M0 520 Q170 440 350 500 T800 478 V1000 H0 Z" fill="#2c1a52" />
      <path d="M0 620 Q210 540 430 604 T800 586 V1000 H0 Z" fill="#1f123e" />
      <path d="M0 760 Q240 676 480 742 T800 726 V1000 H0 Z" fill="#150a2e" />
      {/* the noodle river, widening toward the viewer */}
      <ellipse cx="463" cy="500" rx="66" ry="15" fill="#fff3d6" opacity="0.55" />
      <path
        d="M416 496 Q463 468 510 496 C596 584 508 670 566 748 C636 842 548 916 588 1000 L372 1000 C356 922 452 846 404 762 C348 664 472 586 416 496 Z"
        fill="url(#km-s5-river)"
        opacity="0.96"
      />
      <g fill="none" strokeLinecap="round">
        <path d="M448 510 C492 592 392 668 440 758 C482 836 408 918 424 996" stroke="#e0bd7e" strokeWidth="9" opacity="0.85" />
        <path d="M484 506 C534 588 448 664 500 752 C544 828 472 914 492 998" stroke="#e8cf9e" strokeWidth="8" opacity="0.8" />
        <path d="M464 508 C514 590 420 666 468 756 C510 834 438 918 456 998" stroke="#fff8e6" strokeWidth="7" opacity="0.9" />
        {/* a glint of light flowing down the current */}
        <path className="km-river" d="M464 508 C514 590 420 666 468 756 C510 834 438 918 456 998" stroke="#ffffff" strokeWidth="10" strokeDasharray="90 330" opacity="0.55" />
      </g>
      {/* bowl houses with lit windows */}
      <g>
        <path d="M96 648 a52 34 0 0 0 104 0 Z" fill="#4a2a6e" />
        <path d="M84 648 L148 596 L212 648 Z" fill="#2c1a52" />
        <rect x="132" y="618" width="16" height="16" rx="3" fill="#ffd34d" className="km-tw" />
        <rect x="160" y="618" width="16" height="16" rx="3" fill="#ffe9bd" className="km-tw" style={{ animationDelay: "0.6s" }} />
        <path d="M612 700 a44 29 0 0 0 88 0 Z" fill="#4a2a6e" />
        <path d="M602 700 L656 656 L710 700 Z" fill="#2c1a52" />
        <rect x="644" y="676" width="14" height="14" rx="3" fill="#ffd34d" className="km-tw" style={{ animationDelay: "0.3s" }} />
      </g>
      {/* negi trees */}
      <g>
        {[
          { x: 250, y: 690, r: 30 },
          { x: 706, y: 800, r: 38 },
          { x: 120, y: 836, r: 42 },
          { x: 310, y: 600, r: 22 },
        ].map((t, i) => (
          <g key={i}>
            <rect x={t.x - 6} y={t.y} width="12" height="44" rx="5" fill="#3a2410" />
            <circle cx={t.x} cy={t.y - t.r * 0.5} r={t.r} fill="#2e6e3e" />
            <circle cx={t.x - t.r * 0.4} cy={t.y - t.r * 0.85} r={t.r * 0.55} fill="#3f9155" />
            <circle cx={t.x + t.r * 0.35} cy={t.y - t.r * 0.2} r={t.r * 0.4} fill="#57b06e" opacity="0.85" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Scene 6: the udon continent rises from the sea, seen from above. */
function Slide6() {
  const waves = scatter(26, 17);
  const negi = scatter(30, 19, 560, 560);
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s6-sea" cx="50%" cy="46%" r="80%">
          <stop offset="0%" stopColor="#12407e" />
          <stop offset="55%" stopColor="#0a2a5e" />
          <stop offset="100%" stopColor="#04122e" />
        </radialGradient>
        <radialGradient id="km-s6-land" cx="42%" cy="34%" r="82%">
          <stop offset="0%" stopColor="#fdf0d2" />
          <stop offset="55%" stopColor="#f3ddae" />
          <stop offset="100%" stopColor="#d9b878" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s6-sea)" />
      {/* sea sparkle */}
      {waves.map((s, i) => (
        <path
          key={i}
          d={`M ${s.x - 16} ${s.y} Q ${s.x} ${s.y - 9} ${s.x + 16} ${s.y}`}
          fill="none"
          stroke="#7fc8f8"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.4"
          className="km-tw"
          style={{ animationDelay: `${s.delay}s` }}
        />
      ))}
      {/* the continent: one great dough landmass */}
      <path
        d="M400 168 C566 138 700 292 668 468 C642 616 548 766 402 798 C262 828 128 706 138 542 C146 398 242 198 400 168 Z"
        fill="url(#km-s6-land)"
        stroke="#fff8e6"
        strokeWidth="7"
      />
      <path
        d="M400 168 C566 138 700 292 668 468 C642 616 548 766 402 798 C262 828 128 706 138 542 C146 398 242 198 400 168 Z"
        fill="none"
        stroke="#aee9ff"
        strokeWidth="20"
        opacity="0.22"
        transform="translate(0 10)"
      />
      {/* noodle rivers flowing from the central lake to the coasts */}
      <ellipse cx="404" cy="472" rx="66" ry="46" fill="#fff8e6" />
      <ellipse cx="404" cy="472" rx="44" ry="29" fill="#ffe9bd" />
      <g fill="none" stroke="#fff8e6" strokeLinecap="round">
        <path d="M404 440 C390 356 448 286 428 196" strokeWidth="17" />
        <path d="M462 452 C546 420 606 452 660 420" strokeWidth="15" />
        <path d="M448 508 C520 574 540 664 592 736" strokeWidth="15" />
        <path d="M366 512 C300 590 268 680 214 748" strokeWidth="15" />
        <path d="M344 448 C262 420 206 448 150 428" strokeWidth="14" />
      </g>
      <g fill="none" stroke="#e0bd7e" strokeLinecap="round" opacity="0.8">
        <path d="M404 440 C390 356 448 286 428 196" strokeWidth="5" />
        <path d="M462 452 C546 420 606 452 660 420" strokeWidth="5" />
        <path d="M366 512 C300 590 268 680 214 748" strokeWidth="5" />
      </g>
      {/* mountains in the north */}
      <g>
        <path d="M252 330 L316 238 L380 330 Z" fill="#8a6a4a" />
        <path d="M292 272 L316 238 L340 272 L326 262 L316 274 L306 262 Z" fill="#ffffff" />
        <path d="M420 316 L474 240 L528 316 Z" fill="#7a5c3e" />
        <path d="M452 270 L474 240 L496 270 L484 261 L474 272 L464 261 Z" fill="#ffffff" />
        <path d="M330 352 L378 286 L426 352 Z" fill="#96754f" />
        <path d="M360 312 L378 286 L396 312 L386 304 L378 314 L370 304 Z" fill="#ffffff" />
      </g>
      {/* negi forests */}
      {negi.map((s, i) => (
        <circle key={i} cx={s.x + 120} cy={s.y + 220} r={7 + (i % 3) * 3} fill="#4caf6d" opacity="0.75" />
      ))}
      {/* the continent's serene face */}
      <path d="M330 560 Q352 576 374 560" fill="none" stroke="#8a6a35" strokeWidth="8" strokeLinecap="round" />
      <path d="M434 560 Q456 576 478 560" fill="none" stroke="#8a6a35" strokeWidth="8" strokeLinecap="round" />
      <path d="M382 606 Q404 626 426 606" fill="none" stroke="#8a6a35" strokeWidth="8" strokeLinecap="round" />
      <ellipse cx="316" cy="596" rx="22" ry="12" fill="#f49bb4" opacity="0.7" />
      <ellipse cx="492" cy="596" rx="22" ry="12" fill="#f49bb4" opacity="0.7" />
      {/* drifting clouds */}
      <g fill="#ffffff" opacity="0.85" className="km-cloud">
        <ellipse cx="150" cy="150" rx="74" ry="26" />
        <ellipse cx="196" cy="132" rx="48" ry="22" />
      </g>
      <g fill="#ffffff" opacity="0.7" className="km-cloud" style={{ animationDelay: "1.4s" }}>
        <ellipse cx="652" cy="856" rx="84" ry="28" />
        <ellipse cx="700" cy="836" rx="50" ry="22" />
      </g>
      {/* a little bowl island offshore */}
      <g className="km-bob">
        <path d="M96 856 a46 30 0 0 0 92 0 Z" fill="#e85d75" />
        <ellipse cx="142" cy="856" rx="46" ry="11" fill="#fff3d6" />
        <path d="M112 852 Q142 838 172 852" fill="none" stroke="#e0bd7e" strokeWidth="6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Scene 7: the continent becomes a planet, ringed with noodles. */
function Slide7() {
  const stars = scatter(84, 23);
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s7-bg" cx="50%" cy="46%" r="80%">
          <stop offset="0%" stopColor="#241040" />
          <stop offset="55%" stopColor="#12082e" />
          <stop offset="100%" stopColor="#03020a" />
        </radialGradient>
        <radialGradient id="km-s7-planet" cx="36%" cy="30%" r="82%">
          <stop offset="0%" stopColor="#fffaf0" />
          <stop offset="48%" stopColor="#fdf0d2" />
          <stop offset="78%" stopColor="#f0d69c" />
          <stop offset="100%" stopColor="#c9a35f" />
        </radialGradient>
        <radialGradient id="km-s7-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe9bd" stopOpacity="0.34" />
          <stop offset="60%" stopColor="#b388ff" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#b388ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s7-bg)" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
      ))}
      {/* shooting star */}
      <g className="km-shoot">
        <path d="M640 120 L756 66" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.9" />
        <path d="M652 132 L740 92" stroke="#aee9ff" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
        <path d={sparklePath(636, 122, 14)} fill="#ffffff" />
      </g>
      <circle cx="400" cy="470" r="360" fill="url(#km-s7-glow)" />
      {/* noodle ring, back half */}
      <ellipse cx="400" cy="470" rx="336" ry="94" fill="none" stroke="#fff3d6" strokeWidth="17" strokeDasharray="200 64 130 330" strokeLinecap="round" opacity="0.5" transform="rotate(-15 400 470)" />
      <ellipse cx="400" cy="470" rx="292" ry="80" fill="none" stroke="#ffe9bd" strokeWidth="11" strokeDasharray="160 52 110 268" strokeLinecap="round" opacity="0.4" transform="rotate(-15 400 470)" />
      {/* the dough planet */}
      <g className="km-bob">
        <circle cx="400" cy="470" r="196" fill="url(#km-s7-planet)" />
        <path d="M262 386 Q400 330 538 386" fill="none" stroke="#ffffff" strokeWidth="15" strokeLinecap="round" opacity="0.5" />
        <path d="M240 560 Q400 630 560 560" fill="none" stroke="#d9b878" strokeWidth="9" strokeLinecap="round" opacity="0.75" />
        <ellipse cx="298" cy="420" rx="36" ry="20" fill="#ffffff" opacity="0.45" transform="rotate(-18 298 420)" />
        <ellipse cx="516" cy="540" rx="28" ry="15" fill="#ffffff" opacity="0.38" transform="rotate(14 516 540)" />
        {/* noodle rivers seen from orbit */}
        <g fill="none" stroke="#fff8e6" strokeLinecap="round" opacity="0.9">
          <path d="M300 330 C340 400 300 470 348 540" strokeWidth="13" />
          <path d="M512 336 C478 404 524 478 478 552" strokeWidth="12" />
        </g>
        {/* negi continents */}
        <g fill="#4caf6d" opacity="0.8">
          <circle cx="322" cy="500" r="13" />
          <circle cx="348" cy="522" r="9" />
          <circle cx="486" cy="414" r="11" />
          <circle cx="508" cy="436" r="8" />
        </g>
        {/* face */}
        <circle cx="352" cy="466" r="12" fill="#4a3421" />
        <circle cx="448" cy="466" r="12" fill="#4a3421" />
        <circle cx="356" cy="461" r="4" fill="#ffffff" />
        <circle cx="452" cy="461" r="4" fill="#ffffff" />
        <path d="M376 506 Q400 530 424 506" fill="none" stroke="#4a3421" strokeWidth="8" strokeLinecap="round" />
        <ellipse cx="316" cy="500" rx="21" ry="12" fill="#f49bb4" opacity="0.75" />
        <ellipse cx="484" cy="500" rx="21" ry="12" fill="#f49bb4" opacity="0.75" />
      </g>
      {/* noodle ring, front half (first dash segment = lower half) */}
      <ellipse cx="400" cy="470" rx="336" ry="94" fill="none" stroke="#fff8e6" strokeWidth="19" strokeDasharray="210 60 150 60 190 800" strokeLinecap="round" opacity="0.95" transform="rotate(-15 400 470)" />
      {/* bowl moon */}
      <g className="km-bob" style={{ animationDelay: "0.8s" }}>
        <circle cx="128" cy="206" r="46" fill="url(#km-s7-planet)" />
        <ellipse cx="128" cy="214" rx="84" ry="21" fill="none" stroke="#fff3d6" strokeWidth="9" strokeDasharray="120 48 80 180" strokeLinecap="round" transform="rotate(-14 128 214)" />
        <circle cx="114" cy="200" r="5" fill="#4a3421" />
        <circle cx="142" cy="200" r="5" fill="#4a3421" />
        <path d="M118 218 Q128 227 138 218" fill="none" stroke="#4a3421" strokeWidth="4" strokeLinecap="round" />
      </g>
      <path d={sparklePath(668, 742, 17)} fill="#ffd34d" className="km-tw" />
      <path d={sparklePath(112, 700, 13)} fill="#aee9ff" className="km-tw" style={{ animationDelay: "0.7s" }} />
    </svg>
  );
}

/** Scene 8: the screen tears open; the noodle galaxy spreads out. */
function Slide8() {
  const stars = scatter(90, 3);
  const crack =
    "M-20 560 L120 512 L236 548 L348 486 L452 528 L566 462 L678 506 L820 442";
  return (
    <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="km-s8-bg" cx="50%" cy="46%" r="80%">
          <stop offset="0%" stopColor="#2a1454" />
          <stop offset="52%" stopColor="#140833" />
          <stop offset="100%" stopColor="#05020f" />
        </radialGradient>
        <radialGradient id="km-s8-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="34%" stopColor="#fff3d6" stopOpacity="0.95" />
          <stop offset="72%" stopColor="#ffb7d9" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#ffb7d9" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="km-s8-planet" cx="36%" cy="30%" r="82%">
          <stop offset="0%" stopColor="#fff6e0" />
          <stop offset="58%" stopColor="#f3ddae" />
          <stop offset="100%" stopColor="#c9a35f" />
        </radialGradient>
        <radialGradient id="km-s8-orb" cx="34%" cy="28%" r="85%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="30%" stopColor="#d9c2ff" />
          <stop offset="68%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#4c1d95" />
        </radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#km-s8-bg)" />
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
      <circle cx="400" cy="462" r="150" fill="url(#km-s8-core)" />
      {/* dough planet with a noodle ring, top-left */}
      <g>
        <circle cx="148" cy="196" r="56" fill="url(#km-s8-planet)" />
        <path d="M112 176 Q148 160 184 176" fill="none" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" opacity="0.55" />
        <ellipse cx="148" cy="204" rx="102" ry="26" fill="none" stroke="#fff3d6" strokeWidth="10" strokeDasharray="150 60 90 220" strokeLinecap="round" transform="rotate(-14 148 204)" />
      </g>
      {/* an orb drifting bottom-right */}
      <g className="km-bob">
        <circle cx="652" cy="758" r="44" fill="url(#km-s8-orb)" />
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

/** Scene 9 backdrop: dawn over the new world, illustrated 開闢玉. */
function Slide9() {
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
        <linearGradient id="km-s9-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#160a33" />
          <stop offset="42%" stopColor="#3a1c6e" />
          <stop offset="68%" stopColor="#8e3a7a" />
          <stop offset="86%" stopColor="#e86a5e" />
          <stop offset="100%" stopColor="#ffb703" />
        </linearGradient>
        <radialGradient id="km-s9-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="36%" stopColor="#ffe9bd" stopOpacity="0.75" />
          <stop offset="72%" stopColor="#ffb7d9" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ffb7d9" stopOpacity="0" />
        </radialGradient>
        {orbs.map((o, i) => (
          <radialGradient key={i} id={`km-s9-orb-${i}`} cx="34%" cy="28%" r="85%">
            <stop offset="0%" stopColor={o.c1} />
            <stop offset="30%" stopColor={o.c2} />
            <stop offset="68%" stopColor={o.c3} />
            <stop offset="100%" stopColor={o.c4} />
          </radialGradient>
        ))}
      </defs>
      <rect width="800" height="1000" fill="url(#km-s9-bg)" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.color} className="km-tw" style={{ animationDelay: `${s.delay}s` }} />
      ))}
      <circle cx="400" cy="452" r="330" fill="url(#km-s9-sun)" />
      {/* illustrated 開闢玉 floating around the title */}
      {orbs.map((o, i) => (
        <g key={i} className="km-bob" style={{ animationDelay: o.d }}>
          <circle cx={o.x} cy={o.y} r={o.r + 14} fill={o.c3} opacity="0.22" />
          <circle cx={o.x} cy={o.y} r={o.r} fill={`url(#km-s9-orb-${i})`} />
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

const SLIDES = [Slide1, Slide2, Slide3, Slide4, Slide5, Slide6, Slide7, Slide8, Slide9];

/** Telops for scenes 1–8 (scene 9 carries the title + closing line). */
const TELOPS = [
  { text: "粉と水、それだけだった。", className: "text-lg tracking-[0.35em] sm:text-xl" },
  { text: "捏ねて、捏ねて、", className: "text-lg tracking-[0.4em] sm:text-xl" },
  { text: "生地は、目覚めた。", className: "text-xl font-black tracking-[0.35em] sm:text-2xl" },
  { text: "粉は星屑となり、空へ舞い上がった。", className: "text-base tracking-[0.22em] sm:text-lg" },
  { text: "麺は川となり、大地を巡った。", className: "text-base tracking-[0.25em] sm:text-lg" },
  { text: "やがて、うどん大陸が生まれた。", className: "text-base tracking-[0.22em] sm:text-lg" },
  { text: "大陸は星となり、星は宇宙へ——", className: "text-base tracking-[0.22em] sm:text-lg" },
  { text: "世界は、うどんになった。", className: "text-xl font-black tracking-[0.3em] sm:text-2xl" },
] as const;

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
      style={{ "--km-at": reduced ? "0.15s" : "0.8s" } as CSSProperties}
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
      {/* Nine illustrated scenes, crossfading with slow zooms. Each
          scene's animation runs 0.5s past its length so it stays opaque
          beneath the next scene's fade-in, then hides itself. */}
      {SLIDES.map((Slide, i) => {
        const timing = SCENE_TIMING[i] ?? { at: 0, len: 3 };
        const last = i === SLIDES.length - 1;
        return (
          <div
            key={i}
            aria-hidden="true"
            className={`${last ? "km-scene-final" : "km-scene"} absolute inset-0`}
            style={
              {
                "--km-at": `${timing.at}s`,
                "--km-scene-dur": `${last ? timing.len : timing.len + 0.5}s`,
                "--km-zoom": i % 2 === 0 ? "1.09" : "0.97",
                "--km-rot": i % 2 === 0 ? "0.6deg" : "-0.6deg",
              } as CSSProperties
            }
          >
            <Slide />
          </div>
        );
      })}

      {/* Sunburst behind the title slam */}
      <div
        aria-hidden="true"
        className="km-rays absolute left-1/2 top-[46%] z-[5] aspect-square w-[min(170vw,980px)] rounded-full"
        style={{ "--km-at": "25.8s" } as CSSProperties}
      />

      {/* Title slam (scene 9) */}
      <div className="pointer-events-none absolute inset-x-0 top-[46%] z-[25] -translate-y-1/2 px-4 text-center">
        <p
          className="km-sub font-black tracking-[0.4em] text-white/85 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]"
          style={{ "--km-at": "26.35s" } as CSSProperties}
        >
          ― 第{count}回 ―
        </p>
        <h2
          className="km-title mt-1 text-[clamp(64px,19vw,132px)] font-black leading-none tracking-[0.06em]"
          style={{ "--km-at": "25.9s" } as CSSProperties}
        >
          <span className="rainbow-text">饂飩開闢</span>
        </h2>
        <div className="km-sub mt-5" style={{ "--km-at": "26.5s" } as CSSProperties}>
          {subtitle}
        </div>
      </div>

      {/* Telops, one per scene */}
      {TELOPS.map((t, i) => {
        const timing = SCENE_TIMING[i] ?? { at: 0, len: 3 };
        return (
          <p
            key={i}
            aria-hidden="true"
            className={`km-telop ${telop} ${t.className}`}
            style={
              {
                "--km-at": `${timing.at + (i === 0 ? 0.5 : 0.2)}s`,
                "--km-scene-dur": `${timing.len - 0.1}s`,
              } as CSSProperties
            }
          >
            {t.text}
          </p>
        );
      })}

      {/* Flash at the tear (prestige applies here) */}
      <div
        aria-hidden="true"
        className="km-flash pointer-events-none absolute inset-0 z-[30]"
        style={{ "--km-at": "22.65s" } as CSSProperties}
      />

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
