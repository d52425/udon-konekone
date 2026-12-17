import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { DoughStage, type DoughStageHandle } from "./DoughStage";
import {
  KaibyakuMovie,
  KAIBYAKU_APPLY_MS,
  KAIBYAKU_APPLY_REDUCED_MS,
  KAIBYAKU_MOVIE_MS,
  KAIBYAKU_MOVIE_REDUCED_MS,
  KAIBYAKU_TITLE_MS,
  type KaibyakuMovieProps,
} from "./KaibyakuMovie";
import { startKaibyakuBgm, type KaibyakuBgm } from "./kaibyakuBgm";
import {
ACHIEVEMENTS,
AUTO_UPGRADES,
KNEAD_PER_BALL,
MENUS,
PRESTIGE_BASE_YEN,
PRESTIGE_UPGRADES,
SCALE_AUTO_IDS,
TITLES,
autoCost,
autoMenuMultiplier,
autoMultiplier,
autoPerSec,
clickPower,
clickUpgradeCost,
comboBonusMultiplier,
comboCapOf,
comboCritChance,
comboMultiplier,
comboWindowBonusMsOf,
critChanceBonusOf,
critMultiplierBonusOf,
currentMenu,
currentTitle,
fmt,
fmtPower,
feverBonusMsOf,
fmtYen,
freshState,
blessingComboWindowMs,
blessingCost,
blessingEffectText,
blessingLevel,
menuPriceOf,
normalizeState,
offlineCapSecOf,
offlineMenuBoostOf,
offlineRateOf,
prestigeGain,
prestigeMultiplier,
prestigeTitle,
prestigeYenFor,
startingFunds,
tapMenuMultiplier,
tapMultiplier,
type GameState,
type MenuItem,
type PrestigeUpgrade,
} from "./game";

interface Popup {
  id: number;
  x: number; // % within dough area
  y: number;
  text: string;
  kind: "knead" | "yen" | "crit";
  rot: number;
  scale: number; // grows with the combo at tap time
}

interface Particle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  color: string;
  shape: "dot" | "star" | "spark";
  rot: number;
}

interface Ring {
  id: number;
  x: number;
  y: number;
  crit: boolean;
  color: string;
  delay: number;
  size: number;
}

interface RainSparkle {
  id: number;
  x: number; // % across the stage
  size: number;
  color: string;
  glyph: string;
  delay: number;
  duration: number;
  sway: number;
}

interface Coin {
  id: number;
  dx: number;
  dy: number;
  delay: number;
}

/** 会心の捏ね (critical knead, ×10). Chance climbs with the combo
 *  (see comboCritChance in game.ts). */
const CRIT_MULTIPLIER = 10;

/** Combo survival window: tap again before the gauge drains or the chain
 *  (and its boost) dies. Fever stretches the window so the rush is holdable. */
const COMBO_WINDOW_MS = 1150;
const COMBO_WINDOW_FEVER_MS = 1700;

/** Combo tiers: label + color escalate as the chain grows. */
function comboInfo(combo: number): { label: string; color: string; scale: number } {
  if (combo >= 150) return { label: "宇宙が捏ねられている！！✨🌌", color: "#e85d75", scale: 1.9 };
  if (combo >= 100) return { label: "虹色の神の手！！✨", color: "#e85d75", scale: 1.75 };
  if (combo >= 75) return { label: "暴走モード！！✨", color: "#f59e0b", scale: 1.62 };
  if (combo >= 50) return { label: "キラキラフィーバー！✨", color: "#f59e0b", scale: 1.5 };
  if (combo >= 25) return { label: "キラキラ全開！✨", color: "#e85d75", scale: 1.35 };
  if (combo >= 10) return { label: "きらめいてきた！✦", color: "#d97706", scale: 1.18 };
  return { label: "", color: "var(--accent)", scale: 1 };
}

/** Combo milestones that punch a banner across the stage center. */
const COMBO_MILESTONES: Record<number, string> = {
  10: "✦10 COMBO✦",
  25: "✨25 COMBO✨",
  75: "✨75 COMBO 暴走！！✨",
  100: "🌈100 COMBO🌈",
  150: "🌌150 COMBO🌌",
  200: "👑200 COMBO👑",
};

/** Effect budgets: hard caps on how many effect nodes may be alive at
 *  once, across every overlapping burst. Without these, a fever crit that
 *  also sells a bowl stacked ~290 particles + ~106 rain sparkles + ~52
 *  coins (each with glow shadows), and frame rate fell off a cliff.
 *  New bursts evict the oldest nodes instead of piling on. */
const MAX_POPUPS = 10;
const MAX_PARTICLES = 120;
const MAX_RINGS = 8;
const MAX_RAIN = 44;
const MAX_COINS = 20;

/** Every 50 combo starts キラキラフィーバー: knead power ×3 for a few seconds. */
const FEVER_EVERY = 50;
const FEVER_MS = 7000;
const FEVER_MULTIPLIER = 3;

/** Fever multiplier, raised by the 連打の記憶 blessing. */
function feverMultiplierOf(state: GameState): number {
  return FEVER_MULTIPLIER + blessingLevel(state, "memory_combo");
}

/** Crit multiplier, raised by the 会心の極意 blessing. */
function critMultiplierOf(state: GameState): number {
  return CRIT_MULTIPLIER + 5 * blessingLevel(state, "memory_crit") + critMultiplierBonusOf(state);
}

/** Crit chance for a chain, raised by the 会心の極意 blessing. */
function critChanceOf(state: GameState, combo: number): number {
  return Math.min(
    comboCritChance(combo) + 0.1 * blessingLevel(state, "memory_crit") + critChanceBonusOf(state),
    0.5,
  );
}

const SPARKLE_GLYPHS = ["✦", "✧", "★", "✶", "✴"];

/** Vivid rainbow color, hue drifting with the combo so chains cycle the spectrum. */
function rainbowColor(chain: number, spread = 110): string {
  const hue = Math.floor((chain * 17 + Math.random() * spread) % 360);
  return `hsl(${hue} 95% 62%)`;
}

/** Fixed ambient star-dust field twinkling over the stage (positions in %). */
const AMBIENT_SPARKLES = Array.from({ length: 34 }, (_, i) => ({
  x: (i * 37.7 + 6) % 96 + 2,
  y: (i * 53.3 + 4) % 88 + 4,
  size: 9 + ((i * 7) % 13),
  color: `hsl(${(i * 47) % 360} 95% 68%)`,
  glyph: SPARKLE_GLYPHS[i % SPARKLE_GLYPHS.length] ?? "✦",
  delay: (i % 12) * 0.17,
  duration: 1.5 + (i % 5) * 0.28,
}));

interface Toast {
  id: number;
  emoji: string;
  title: string;
  desc: string;
}

interface OfflineReport {
  bowls: number;
  earned: number;
  minutes: number;
}

/** Add knead points; converts completed balls into served bowls + sales. */
function applyKnead(state: GameState, amount: number): { next: GameState; bowls: number; earned: number } {
  const menu = currentMenu(state);
  const progress = state.kneadProgress + amount;
  const bowls = Math.floor(progress / KNEAD_PER_BALL);
  const earned = bowls * menuPriceOf(state, menu);
  return {
    bowls,
    earned,
    next: {
      ...state,
      kneadProgress: progress - bowls * KNEAD_PER_BALL,
      money: state.money + earned,
      totalBowls: state.totalBowls + bowls,
      totalEarned: state.totalEarned + earned,
      runEarned: (state.runEarned ?? 0) + earned,
      totalKnead: state.totalKnead + amount,
    },
  };
}

export function App() {
  const saveQuery = useQuery({ queryKey: ["save"], queryFn: () => api.getSave({}) });
  const [game, setGame] = useState<GameState | null>(null);
  const [tab, setTab] = useState<"upgrades" | "menu" | "achievements" | "kaibyaku">("upgrades");
  const [buyQty, setBuyQty] = useState<1 | 10 | 100 | 1000>(1);
  const [blessingQty, setBlessingQty] = useState<1 | 10 | 100>(1);
  const [popups, setPopups] = useState<Popup[]>([]);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [rings, setRings] = useState<Ring[]>([]);
  const [coins, setCoins] = useState<Coin[]>([]);
  const [rain, setRain] = useState<RainSparkle[]>([]);
  const [combo, setCombo] = useState(0);
  const [comboLeftMs, setComboLeftMs] = useState(0);
  const [feverEndsAt, setFeverEndsAt] = useState(0);
  const [feverDurationMs, setFeverDurationMs] = useState(FEVER_MS);
  const [feverLeftMs, setFeverLeftMs] = useState(0);
  const [feverBannerKey, setFeverBannerKey] = useState(0);
  const [raysKey, setRaysKey] = useState(0);
  const [milestone, setMilestone] = useState<{ key: number; text: string } | null>(null);
  const [shake, setShake] = useState<"" | "sm" | "lg">("");
  const [moneyPopKey, setMoneyPopKey] = useState(0);
  const [critFlashKey, setCritFlashKey] = useState(0);
  const [critFace, setCritFace] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bowlPopKey, setBowlPopKey] = useState(0);
  const [offline, setOffline] = useState<OfflineReport | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmPrestige, setConfirmPrestige] = useState(false);
  const [kaibyakuKey, setKaibyakuKey] = useState(0);
  // 開闢ムービー cut-in: display props while it plays, null when idle.
  const [movie, setMovie] = useState<Omit<KaibyakuMovieProps, "onSkip"> | null>(null);
  const [muted, setMuted] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);

  const gameRef = useRef<GameState | null>(null);
  gameRef.current = game;
  const idRef = useRef(1);
  const knownAchievementsRef = useRef<Set<string> | null>(null);
  const knownTitleRef = useRef<string | null>(null);
  const lastSavedJsonRef = useRef<string>("");
  const resettingRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);
  const comboRef = useRef<{ count: number; last: number }>({ count: 0, last: 0 });
  const chainRef = useRef(0); // live combo length, read by the auto-knead tick
  const comboDeadlineRef = useRef(0);
  const comboWindowRef = useRef(COMBO_WINDOW_MS);
  const comboTimeoutRef = useRef<number | undefined>(undefined);
  const critTimeoutRef = useRef<number | undefined>(undefined);
  const pendingYenRef = useRef(0);
  const lastYenPopupRef = useRef(0);
  const feverEndsAtRef = useRef(0);
  const lastTrailRef = useRef(0);
  const lastRainRef = useRef(0);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const doughAreaRef = useRef<HTMLDivElement | null>(null);
  const doughRef = useRef<DoughStageHandle | null>(null);
  // Movie bookkeeping: the precomputed post-prestige state (null for a
  // preview), whether the flash-moment reset already landed, and the
  // timers driving apply/finish so a skip can cancel them.
  const movieActiveRef = useRef(false);
  const movieNextRef = useRef<GameState | null>(null);
  const movieGainRef = useRef(0);
  const moviePreviewRef = useRef(false);
  const movieAppliedRef = useRef(false);
  const movieTimersRef = useRef<number[]>([]);
  const movieBgmRef = useRef<KaibyakuBgm | null>(null);
  const lastSquishRef = useRef(0);

  const saveMutation = useMutation({
    mutationFn: (state: GameState) => api.saveGame({ state }),
    onSuccess: (data, state) => {
      lastSavedJsonRef.current = JSON.stringify(state);
      setSavedAt(data.updatedAt);
      setSaveError(false);
    },
    onError: () => setSaveError(true),
  });
  const saveMutateRef = useRef(saveMutation.mutate);
  saveMutateRef.current = saveMutation.mutate;

  const resetMutation = useMutation({
    mutationFn: () => api.resetGame({}),
    onSuccess: () => {
      const fresh = freshState();
      lastSavedJsonRef.current = JSON.stringify(fresh);
      knownAchievementsRef.current = new Set();
      knownTitleRef.current = currentTitle(0).name;
      setGame(fresh);
      chainRef.current = 0;
      comboRef.current = { count: 0, last: 0 };
      setCombo(0);
      setComboLeftMs(0);
      feverEndsAtRef.current = 0;
      setFeverEndsAt(0);
      setConfirmReset(false);
      setSavedAt(null);
      resettingRef.current = false;
    },
    onError: () => {
      resettingRef.current = false;
      setSaveError(true);
    },
  });

  // --- Initial load + offline progress -------------------------------------
  useEffect(() => {
    if (game !== null || !saveQuery.data) return;
    const { state, updatedAt } = saveQuery.data;
    let initial = state ? normalizeState(state as GameState) : freshState();
    if (state && updatedAt) {
      const elapsedSec = (Date.now() - new Date(updatedAt).getTime()) / 1000;
      const rate = autoPerSec(initial) * autoMultiplier(initial) * autoMenuMultiplier(initial);
      if (elapsedSec > 60 && rate > 0) {
        // ブラックホールうどん提供中の離席は、客も金も吸い込まれ続ける。
        const bh = offlineMenuBoostOf(initial);
        const effective =
          Math.min(elapsedSec, offlineCapSecOf(initial) + bh.capBonusSec) *
          (offlineRateOf(initial) + bh.rateBonus);
        const { next, bowls, earned } = applyKnead(initial, rate * effective);
        initial = next;
        if (bowls >= 1) {
          setOffline({ bowls, earned, minutes: Math.floor(elapsedSec / 60) });
        }
      }
    }
    knownAchievementsRef.current = new Set(
      ACHIEVEMENTS.filter((a) => a.check(initial)).map((a) => a.id),
    );
    knownTitleRef.current = currentTitle(initial.totalBowls).name;
    lastSavedJsonRef.current = state ? JSON.stringify(state) : "";
    setSavedAt(updatedAt);
    setGame(initial);
  }, [saveQuery.data, game]);

  // --- Auto-knead tick ------------------------------------------------------
  useEffect(() => {
    if (!game) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 1);
      last = now;
      const current = gameRef.current;
      if (!current) return;
      const rate = autoPerSec(current) * autoMultiplier(current) * autoMenuMultiplier(current);
      if (rate <= 0) return;
      // The combo boost drives the whole shop, not just your taps:
      // keep chaining and every machine kneads faster too.
      const boost =
        comboMultiplier(chainRef.current, comboCapOf(current)) *
        (Date.now() < feverEndsAtRef.current ? feverMultiplierOf(current) : 1);
      const { next, bowls, earned } = applyKnead(current, rate * boost * dt);
      setGame(next);
      if (bowls > 0) {
        pendingYenRef.current += earned;
        if (now - lastYenPopupRef.current > 800) {
          lastYenPopupRef.current = now;
          const total = pendingYenRef.current;
          pendingYenRef.current = 0;
          addPopup(82, 30, `+${fmtYen(total)}`, "yen");
          setBowlPopKey((k) => k + 1);
        }
      }
    }, 100);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game !== null]);

  // --- Autosave -------------------------------------------------------------
  useEffect(() => {
    if (!game) return;
    const trySave = () => {
      const current = gameRef.current;
      if (!current || resettingRef.current) return;
      const json = JSON.stringify(current);
      if (json !== lastSavedJsonRef.current) {
        saveMutateRef.current(current);
      }
    };
    const timer = window.setInterval(trySave, 4000);
    const onHidden = () => {
      if (document.visibilityState === "hidden") trySave();
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [game !== null]);

  // --- Fever countdown --------------------------------------------------------
  useEffect(() => {
    if (feverEndsAt <= 0) return;
    const tick = () => setFeverLeftMs(Math.max(0, feverEndsAt - Date.now()));
    tick();
    const timer = window.setInterval(tick, 125);
    return () => window.clearInterval(timer);
  }, [feverEndsAt]);

  // --- Combo gauge drain ------------------------------------------------------
  useEffect(() => {
    if (combo <= 0) {
      setComboLeftMs(0);
      return;
    }
    const tick = () =>
      setComboLeftMs(Math.max(0, comboDeadlineRef.current - performance.now()));
    tick();
    const timer = window.setInterval(tick, 75);
    return () => window.clearInterval(timer);
  }, [combo]);

  // --- Achievement / title toasts -------------------------------------------
  useEffect(() => {
    if (!game || knownAchievementsRef.current === null) return;
    for (const a of ACHIEVEMENTS) {
      if (a.check(game) && !knownAchievementsRef.current.has(a.id)) {
        knownAchievementsRef.current.add(a.id);
        addToast(a.emoji, `実績解除：${a.name}`, a.desc);
      }
    }
    const title = currentTitle(game.totalBowls).name;
    if (knownTitleRef.current !== null && title !== knownTitleRef.current) {
      knownTitleRef.current = title;
      addToast("🏅", `称号アップ：${title}`, `累計${fmt(game.totalBowls)}杯提供！`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  // --- 開闢ムービー: Esc skips; timers die with the component ---------------
  useEffect(() => {
    if (!movie) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finishKaibyakuMovie();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie]);

  useEffect(
    () => () => {
      movieTimersRef.current.forEach((t) => window.clearTimeout(t));
      movieBgmRef.current?.stop();
    },
    [],
  );

  function addPopup(x: number, y: number, text: string, kind: Popup["kind"], rot = 0, scale = 1) {
    const id = idRef.current++;
    setPopups((prev) => [...prev.slice(-(MAX_POPUPS - 1)), { id, x, y, text, kind, rot, scale }]);
    window.setTimeout(
      () => setPopups((prev) => prev.filter((p) => p.id !== id)),
      kind === "crit" ? 1250 : 950,
    );
  }

  function addRing(x: number, y: number, crit: boolean, chain = 0) {
    // Double ring: a bright core ring plus a delayed rainbow echo.
    const burst: Ring[] = [
      {
        id: idRef.current++,
        x,
        y,
        crit,
        color: crit ? "#ffb703" : rainbowColor(chain, 60),
        delay: 0,
        size: crit ? 230 : 130,
      },
      {
        id: idRef.current++,
        x,
        y,
        crit,
        color: rainbowColor(chain + 9, 60),
        delay: 0.09,
        size: crit ? 300 : 175,
      },
    ];
    setRings((prev) => [...prev, ...burst].slice(-MAX_RINGS));
    const firstId = burst[0]?.id ?? 0;
    const lastId = burst[burst.length - 1]?.id ?? 0;
    window.setTimeout(
      () => setRings((prev) => prev.filter((r) => r.id < firstId || r.id > lastId)),
      760,
    );
  }

  /** Sparkles raining over the whole stage (crit / fever / big sales). */
  function sparkleRain(count: number, chain = 0) {
    // Overlapping small rains (every bowl sale, every crit) are what
    // stacked up; let one rain finish before starting another small one.
    // Big celebration rains always go through.
    const now = performance.now();
    if (count <= 22 && now - lastRainRef.current < 350) return;
    lastRainRef.current = now;
    const burst: RainSparkle[] = Array.from({ length: Math.min(count, 30) }, () => ({
      id: idRef.current++,
      x: 2 + Math.random() * 96,
      size: 13 + Math.random() * 22,
      color: rainbowColor(chain, 360),
      glyph: SPARKLE_GLYPHS[Math.floor(Math.random() * SPARKLE_GLYPHS.length)] ?? "✦",
      delay: Math.random() * 0.45,
      duration: 1.15 + Math.random() * 0.8,
      sway: -46 + Math.random() * 92,
    }));
    setRain((prev) => [...prev, ...burst].slice(-MAX_RAIN));
    const firstId = burst[0]?.id ?? 0;
    const lastId = burst[burst.length - 1]?.id ?? 0;
    window.setTimeout(
      () => setRain((prev) => prev.filter((r) => r.id < firstId || r.id > lastId)),
      2300,
    );
  }

  function burstCoins(count: number) {
    const burst: Coin[] = Array.from({ length: Math.min(count, 14) }, () => ({
      id: idRef.current++,
      dx: -90 + Math.random() * 70,
      dy: -(70 + Math.random() * 110),
      delay: Math.random() * 0.12,
    }));
    setCoins((prev) => [...prev, ...burst].slice(-MAX_COINS));
    const firstId = burst[0]?.id ?? 0;
    const lastId = burst[burst.length - 1]?.id ?? 0;
    window.setTimeout(
      () => setCoins((prev) => prev.filter((c) => c.id < firstId || c.id > lastId)),
      1050,
    );
  }

  function vibrate(pattern: number | number[]) {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Haptics are decorative; ignore failures.
    }
  }

  function addToast(emoji: string, title: string, desc: string) {
    const id = idRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, emoji, title, desc }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }

  function playTone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gainPeak: number,
    slideTo = 0.6,
    delay = 0,
  ) {
    if (muted) return;
    try {
      audioRef.current ??= new AudioContext();
      const ctx = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(freq * slideTo, 1), start + dur);
      gain.gain.setValueAtTime(gainPeak, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    } catch {
      // Sound is decorative; ignore failures.
    }
  }

  /** Short filtered-noise "poof" of flour on each tap. */
  function playPoof(comboCount: number, gainPeak = 0.16) {
    if (muted) return;
    try {
      audioRef.current ??= new AudioContext();
      const ctx = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const dur = 0.09;
      // Reuse one noise buffer instead of allocating + filling per tap.
      if (!noiseBufferRef.current) {
        const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        }
        noiseBufferRef.current = buffer;
      }
      const buffer = noiseBufferRef.current;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 700 + Math.min(comboCount, 40) * 25;
      filter.Q.value = 0.9;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainPeak, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start();
    } catch {
      // Sound is decorative; ignore failures.
    }
  }

  /** キラキラ: a few high pentatonic glints, climbing with the combo. */
  function playSparkle(chain: number, notes = 3, baseDelay = 0) {
    const scale = [1568, 1760, 2093, 2349, 2637, 3136, 3520, 4186];
    const startIdx = Math.min(Math.floor(chain / 8), 4);
    for (let i = 0; i < notes; i++) {
      const idx = Math.min(startIdx + i + Math.floor(Math.random() * 2), scale.length - 1);
      playTone(scale[idx] ?? 2093, 0.22, "sine", 0.028, 1, baseDelay + i * 0.045);
    }
  }

  /** Rising glissando for crits and fever start. */
  function playGlissando() {
    const scale = [1047, 1319, 1568, 2093, 2637, 3136, 4186, 5274];
    scale.forEach((freq, i) => playTone(freq, 0.3, "triangle", 0.045, 1, i * 0.05));
  }

  function kneadAt(xPct: number, yPct: number) {
    const current = gameRef.current;
    if (!current) return;
    const now = performance.now();
    // Chain survives only while the gauge is alive; the gauge refills
    // on every tap, so stopping means watching the boost drain away.
    comboRef.current.count = now < comboDeadlineRef.current ? comboRef.current.count + 1 : 0;
    comboRef.current.last = now;
    const chain = comboRef.current.count + 1;
    chainRef.current = chain;
    setCombo(chain);

    // キラキラフィーバー starts every 50 combo and triples knead power.
    const feverStart = chain % FEVER_EVERY === 0;
    if (feverStart) {
      const durationMs = FEVER_MS + feverBonusMsOf(current);
      const endsAt = Date.now() + durationMs;
      feverEndsAtRef.current = endsAt;
      setFeverEndsAt(endsAt);
      setFeverDurationMs(durationMs);
      setFeverBannerKey((k) => k + 1);
      setRaysKey((k) => k + 1);
      sparkleRain(46, chain);
      doughRef.current?.hop(300);
      playGlissando();
      vibrate([30, 40, 30, 40, 90]);
    }
    const fever = Date.now() < feverEndsAtRef.current;

    const windowMs =
      (fever ? COMBO_WINDOW_FEVER_MS : COMBO_WINDOW_MS) +
      blessingComboWindowMs(current) +
      comboWindowBonusMsOf(current);
    comboWindowRef.current = windowMs;
    comboDeadlineRef.current = now + windowMs;
    setComboLeftMs(windowMs);
    window.clearTimeout(comboTimeoutRef.current);
    comboTimeoutRef.current = window.setTimeout(() => {
      comboRef.current.count = 0;
      chainRef.current = 0;
      setCombo(0);
      // コンボ清算: a long chain pays out when it ends, so even losing
      // the boost feels like a reward — and begs an immediate restart.
      if (chain >= 20) {
        const latest = gameRef.current;
        if (latest) {
          const bonus =
            Math.floor(chain / 10) * menuPriceOf(latest) * comboBonusMultiplier(latest);
          setGame({
            ...latest,
            money: latest.money + bonus,
            totalEarned: latest.totalEarned + bonus,
            runEarned: (latest.runEarned ?? 0) + bonus,
          });
          setMilestone({ key: idRef.current++, text: `${chain} COMBO 終了！` });
          addPopup(50, 60, `コンボ清算 +${fmtYen(bonus)}`, "yen", -3, 1.15);
          burstCoins(16);
          setMoneyPopKey((k) => k + 1);
          playTone(784, 0.22, "triangle", 0.08, 0.66);
          playTone(523, 0.34, "triangle", 0.08, 0.66, 0.13);
          vibrate([20, 30, 45]);
        }
      }
    }, windowMs);

    // THE BOOST: combo multiplier scales every tap (and the auto shop),
    // crit chance climbs with it, fever stacks on top.
    const boost = comboMultiplier(chain, comboCapOf(current));
    const crit = Math.random() < critChanceOf(current, chain);
    const power =
      clickPower(current) *
      tapMultiplier(current) *
      tapMenuMultiplier(current) *
      boost *
      (crit ? critMultiplierOf(current) : 1) *
      (fever ? feverMultiplierOf(current) : 1);
    const prevBest = current.bestCombo ?? 0;
    const applied = applyKnead(
      {
        ...current,
        totalClicks: current.totalClicks + 1,
        bestCombo: Math.max(prevBest, chain),
      },
      power,
    );
    let next = applied.next;
    const { bowls, earned } = applied;

    const milestoneText = COMBO_MILESTONES[chain];
    if (milestoneText) {
      // Milestone payout: instant sales bonus, bigger the longer the chain.
      const bonus =
        Math.floor(chain / 10) * menuPriceOf(current) * comboBonusMultiplier(current);
      next = {
        ...next,
        money: next.money + bonus,
        totalEarned: next.totalEarned + bonus,
        runEarned: (next.runEarned ?? 0) + bonus,
      };
      setMilestone({ key: idRef.current++, text: milestoneText });
      setRaysKey((k) => k + 1);
      sparkleRain(24 + Math.min(chain / 2, 40), chain);
      addPopup(50, 66, `🎁コンボボーナス +${fmtYen(bonus)}`, "yen", -3, 1.1);
      burstCoins(18);
      setMoneyPopKey((k) => k + 1);
      playGlissando();
      vibrate([25, 35, 25, 35, 70]);
    }
    setGame(next);

    // Breaking your own record, live.
    if (prevBest >= 10 && chain === prevBest + 1 && !milestoneText) {
      setMilestone({ key: idRef.current++, text: "🏆自己ベスト更新！🏆" });
      sparkleRain(36, chain);
      playGlissando();
      vibrate([30, 40, 30, 40, 90]);
    }

    // Every 10 combo the boost visibly steps up.
    if (chain % 10 === 0) {
      addPopup(50, 16, `🔥BOOST ×${boost.toFixed(1)}🔥`, "crit", -2, 0.95);
      playTone(659, 0.18, "triangle", 0.09, 1.5);
      playTone(988, 0.26, "triangle", 0.09, 1.5, 0.08);
    }

    // Floating number: rainbow and huge on a crit, sparkle-framed in fever.
    addPopup(
      xPct,
      yPct,
      crit ? `✦会心！+${fmtPower(power)}✦` : fever ? `✦+${fmtPower(power)}✦` : `+${fmtPower(power)}`,
      crit ? "crit" : "knead",
      -11 + Math.random() * 22,
      1 + Math.min(chain / 55, 1.15) + (crit ? 0.25 : 0),
    );
    addRing(xPct, yPct, crit || fever, chain);

    // Star-dust burst: mostly rainbow sparkles, more/farther as combo climbs.
    const burstCount =
      (crit ? 30 : fever ? 22 : 11) + Math.min(Math.floor(chain * 0.35), 20);
    const burst: Particle[] = Array.from({ length: burstCount }, () => {
      const angle = Math.random() * Math.PI * 2;
      const dist =
        (crit ? 90 : 56) +
        Math.random() * ((crit ? 190 : fever ? 150 : 96) + Math.min(chain * 1.6, 170));
      const roll = Math.random();
      const shape: Particle["shape"] = roll < 0.5 ? "star" : roll < 0.82 ? "spark" : "dot";
      return {
        id: idRef.current++,
        x: xPct,
        y: yPct,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 44,
        size:
          shape === "dot"
            ? 3 + Math.random() * 6
            : 12 + Math.random() * (crit ? 22 : 15) + Math.min(chain / 6, 14),
        color:
          Math.random() < 0.22
            ? (["#ffffff", "#ffd34d", "#fff3b0"][Math.floor(Math.random() * 3)] ?? "#ffffff")
            : rainbowColor(chain),
        shape,
        rot: -220 + Math.random() * 440,
      };
    });
    setParticles((prev) => [...prev, ...burst].slice(-MAX_PARTICLES));
    const firstId = burst[0]?.id ?? 0;
    const lastId = burst[burst.length - 1]?.id ?? 0;
    window.setTimeout(
      () => setParticles((prev) => prev.filter((p) => p.id < firstId || p.id > lastId)),
      760,
    );

    // Sound: pitch ladder + flour poof + キラキラ glints on every tap.
    playPoof(chain);
    playTone(300 + Math.min(chain, 36) * 16, 0.12, "sine", 0.11);
    playSparkle(chain, chain >= 50 ? 4 : fever || chain >= 25 ? 3 : 2);
    if (chain >= 25) {
      // Sub thump under every tap once the chain is rampaging.
      playTone(72 + Math.min(chain, 100) * 0.5, 0.16, "sine", 0.16, 0.5);
    }
    if (chain >= 10) {
      playTone(600 + Math.min(chain, 36) * 32, 0.09, "triangle", 0.04, 0.8);
    }
    if (chain === 10 || chain === 25 || chain % FEVER_EVERY === 0) {
      playTone(523, 0.35, "triangle", 0.09, 2.4);
      addRing(50, 46, true, chain);
      sparkleRain(chain === 10 ? 14 : 26, chain);
    }

    if (crit) {
      doughRef.current?.slam(xPct, yPct);
      setCritFlashKey((k) => k + 1);
      setRaysKey((k) => k + 1);
      setCritFace(true);
      window.clearTimeout(critTimeoutRef.current);
      critTimeoutRef.current = window.setTimeout(() => setCritFace(false), 480);
      setShake("lg");
      sparkleRain(30, chain);
      playTone(96, 0.32, "sine", 0.3, 0.45);
      playGlissando();
      vibrate([35, 40, 70]);
    } else if (!feverStart) {
      vibrate(fever ? 14 : 8);
    }

    if (bowls > 0) {
      if (!crit) doughRef.current?.hop(135);
      addPopup(82, 26, `✦+${fmtYen(earned)}✦`, "yen", -4 + Math.random() * 8);
      setBowlPopKey((k) => k + 1);
      setMoneyPopKey((k) => k + 1);
      burstCoins(crit || fever ? 20 : 12);
      sparkleRain(fever ? 22 : 12, chain);
      if (!crit) setShake("sm");
      // Coin arpeggio + sparkle glints: チャリーン♪✨
      playTone(988, 0.16, "square", 0.035, 1);
      playTone(1319, 0.3, "square", 0.035, 1, 0.07);
      playTone(1568, 0.34, "triangle", 0.07, 1, 0.14);
      playSparkle(chain, 4, 0.16);
      vibrate(crit ? [35, 40, 70] : 22);
    }
  }

  /** Dragging through the dough: sparkle trail + wet squish sounds. */
  function onDoughDrag(xPct: number, yPct: number, speed: number) {
    const now = performance.now();
    if (speed > 140 && now - lastSquishRef.current > 170) {
      lastSquishRef.current = now;
      playPoof(comboRef.current.count + 1, Math.min(0.05 + speed / 9000, 0.15));
    }
    if (now - lastTrailRef.current < 36) return;
    lastTrailRef.current = now;
    const chain = comboRef.current.count + 1;
    const trail: Particle[] = Array.from({ length: 3 }, () => ({
      id: idRef.current++,
      x: xPct + (Math.random() * 6 - 3),
      y: yPct + (Math.random() * 6 - 3),
      dx: Math.random() * 56 - 28,
      dy: -26 - Math.random() * 48,
      size: 10 + Math.random() * 13,
      color: rainbowColor(chain),
      shape: Math.random() < 0.6 ? "star" : "spark",
      rot: -160 + Math.random() * 320,
    }));
    setParticles((prev) => [...prev, ...trail].slice(-MAX_PARTICLES));
    const firstId = trail[0]?.id ?? 0;
    const lastId = trail[trail.length - 1]?.id ?? 0;
    window.setTimeout(
      () => setParticles((prev) => prev.filter((p) => p.id < firstId || p.id > lastId)),
      760,
    );
  }

  function buyAuto(id: string) {
    const current = gameRef.current;
    if (!current) return;
    const upgrade = AUTO_UPGRADES.find((u) => u.id === id);
    if (!upgrade) return;
    const owned = current.autoCounts[id] ?? 0;
    const cost = autoCost(upgrade, owned, buyQty);
    if (current.money < cost) return;
    setGame({
      ...current,
      money: current.money - cost,
      autoCounts: { ...current.autoCounts, [id]: owned + buyQty },
    });
    playTone(660, 0.15, "triangle", 0.08);
    // ×1000まとめ買い: a thousand at once gets the full celebration —
    // banner, flash, rays, screen shake and two staggered waves of
    // sparkles/coins (each wave stays inside the particle caps).
    if (buyQty === 1000) {
      addToast(
        "🌈",
        `${upgrade.name} ×1000 購入！！！`,
        `合計×${(owned + 1000).toLocaleString("ja-JP")}、+${fmt(upgrade.perSec * autoMultiplier(current) * 1000)}こね/秒アップ！！`,
      );
      setMilestone({ key: idRef.current++, text: "🌈×1000 購入！！🌈" });
      setCritFlashKey((k) => k + 1);
      setRaysKey((k) => k + 1);
      setShake("lg");
      sparkleRain(60, 200);
      burstCoins(20);
      window.setTimeout(() => {
        sparkleRain(60, 200);
        burstCoins(20);
      }, 420);
      doughRef.current?.hop(380);
      playGlissando();
      playSparkle(200, 8, 0.18);
      vibrate([40, 50, 40, 50, 40, 50, 160]);
    }
    // ×100まとめ買い: a hundred at once deserves a fanfare.
    if (buyQty === 100) {
      addToast(
        "💯",
        `${upgrade.name} ×100 購入！！`,
        `合計×${owned + 100}、+${fmt(upgrade.perSec * autoMultiplier(current) * 100)}こね/秒アップ！`,
      );
      sparkleRain(50, 100);
      burstCoins(20);
      doughRef.current?.hop(260);
      playGlissando();
      vibrate([30, 40, 30, 40, 90]);
    }
    // First of a scale tier (大陸 → 星 → 宇宙 → 神話5段): the whole
    // stage changes scale — celebrate it.
    if (owned === 0 && (SCALE_AUTO_IDS as readonly string[]).includes(id)) {
      const isFinal = id === "souseishin";
      setMilestone({
        key: idRef.current++,
        text: isFinal ? "🌞饂飩創世神 降臨！！🌞" : `✨${upgrade.name}誕生！！✨`,
      });
      setRaysKey((k) => k + 1);
      sparkleRain(isFinal ? 90 : 70, isFinal ? 220 : 100);
      burstCoins(24);
      doughRef.current?.hop(340);
      if (isFinal) {
        setKaibyakuKey((k) => k + 1);
        setShake("lg");
      }
      addToast(upgrade.emoji, `${upgrade.name} 誕生！`, `${upgrade.desc}捏ね場の景色が変わった！`);
      playGlissando();
      vibrate([40, 50, 40, 50, 120]);
    }
  }

  function buyClickUpgrade() {
    const current = gameRef.current;
    if (!current) return;
    const cost = clickUpgradeCost(current.clickLevel);
    if (current.money < cost) return;
    setGame({ ...current, money: current.money - cost, clickLevel: current.clickLevel + 1 });
    playTone(660, 0.15, "triangle", 0.08);
  }

  function unlockMenu(menu: MenuItem) {
    const current = gameRef.current;
    if (!current || current.money < menu.unlockCost) return;
    setGame({
      ...current,
      money: current.money - menu.unlockCost,
      unlockedMenus: [...current.unlockedMenus, menu.id],
      currentMenu: menu.id,
    });
    addToast(
      menu.emoji,
      `${menu.name} 解放！`,
      `1杯 ${fmtYen(menuPriceOf(current, menu))} で提供開始${menu.effect ? `。効果：${menu.effect}` : ""}`,
    );
    playTone(990, 0.3, "triangle", 0.1);
  }

  function selectMenu(id: string) {
    const current = gameRef.current;
    if (!current) return;
    setGame({ ...current, currentMenu: id });
  }

  /** 饂飩開闢: unmake this run, gain 開闢玉, knead the world anew.
   *  Lifetime records, achievements, titles, best combo and blessings
   *  survive; money, equipment, click level and menus return to zero.
   *  Confirming starts the 開闢ムービー cut-in; the reset itself lands
   *  under the movie's white flash, and the celebration effects fire as
   *  the letterbox retracts onto the new world. Skipping applies both
   *  immediately. */
  function startPrestige() {
    const current = gameRef.current;
    if (!current || movieActiveRef.current) return;
    const gain = prestigeGain(current.runEarned ?? 0);
    if (gain < 1) return;
    const next: GameState = {
      ...freshState(),
      // lifetime records carry over
      totalBowls: current.totalBowls,
      totalClicks: current.totalClicks,
      totalKnead: current.totalKnead,
      totalEarned: current.totalEarned,
      bestCombo: current.bestCombo ?? 0,
      startedAt: current.startedAt,
      // prestige state
      prestigeCount: (current.prestigeCount ?? 0) + 1,
      orbs: (current.orbs ?? 0) + gain,
      totalOrbs: (current.totalOrbs ?? 0) + gain,
      runEarned: 0,
      prestigeUpgrades: current.prestigeUpgrades ?? {},
      // 前世の蓄え: start the new world with funds (grows per level)
      money: startingFunds(current),
    };
    setConfirmPrestige(false);
    playKaibyakuMovie({
      gain,
      count: next.prestigeCount,
      multiplier: prestigeMultiplier(next),
      title: prestigeTitle(next.prestigeCount),
      preview: false,
      next,
    });
  }

  /** Watch the cut-in without unmaking anything (開闢 tab preview). */
  function previewPrestigeMovie() {
    const current = gameRef.current;
    if (!current || movieActiveRef.current) return;
    const gain = Math.max(prestigeGain(current.runEarned ?? 0), 1);
    playKaibyakuMovie({
      gain,
      count: (current.prestigeCount ?? 0) + 1,
      multiplier: 1 + ((current.totalOrbs ?? 0) + gain) * 0.05,
      title: prestigeTitle((current.prestigeCount ?? 0) + 1),
      preview: true,
      next: null,
    });
  }

  function playKaibyakuMovie(args: {
    gain: number;
    count: number;
    multiplier: number;
    title: string | null;
    preview: boolean;
    next: GameState | null;
  }) {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    movieActiveRef.current = true;
    movieNextRef.current = args.next;
    movieGainRef.current = args.gain;
    moviePreviewRef.current = args.preview;
    movieAppliedRef.current = false;
    setMovie({
      gain: args.gain,
      count: args.count,
      multiplier: args.multiplier,
      title: args.title,
      preview: args.preview,
      reduced,
    });
    const timers = [
      window.setTimeout(
        applyPrestige,
        reduced ? KAIBYAKU_APPLY_REDUCED_MS : KAIBYAKU_APPLY_MS,
      ),
      window.setTimeout(
        finishKaibyakuMovie,
        reduced ? KAIBYAKU_MOVIE_REDUCED_MS : KAIBYAKU_MOVIE_MS,
      ),
    ];
    if (!reduced) {
      // SF synth BGM (kaibyakuBgm.ts): the 30s score — heartbeat and
      // kneading thumps, awakening swell, stardust/river arpeggios,
      // continent drums, riser into the tear, title boom. Skipping
      // stops it in finishKaibyakuMovie. Mute setting wins.
      if (!muted) {
        try {
          audioRef.current ??= new AudioContext();
          const ctx = audioRef.current;
          if (ctx.state === "suspended") void ctx.resume();
          movieBgmRef.current = startKaibyakuBgm(ctx);
        } catch {
          movieBgmRef.current = null; // BGM is decorative
        }
      }
      const cue = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
      cue(400, () => vibrate(25));
      cue(1500, () => vibrate(25));
      cue(2600, () => vibrate(25));
      cue(KAIBYAKU_TITLE_MS, () => vibrate([70, 40, 150]));
    }
    movieTimersRef.current = timers;
  }

  /** The flash moment: the old world is unmade (real prestige only). */
  function applyPrestige() {
    if (movieAppliedRef.current) return;
    movieAppliedRef.current = true;
    if (!movieBgmRef.current) {
      // No BGM (muted / reduced motion / skipped): slam by hand.
      // Sub thump + chord + flour burst.
      playTone(58, 1.1, "sine", 0.38, 0.45);
      [523, 659, 784, 1047].forEach((freq) => playTone(freq, 1.2, "triangle", 0.085, 1));
      playPoof(40, 0.22);
    }
    vibrate([80, 40, 170]);
    const next = movieNextRef.current;
    if (!next) return; // preview: nothing to unmake
    setGame(next);
    saveMutateRef.current(next);
    // The chain and fever belong to the old world.
    window.clearTimeout(comboTimeoutRef.current);
    comboRef.current = { count: 0, last: 0 };
    chainRef.current = 0;
    setCombo(0);
    setComboLeftMs(0);
    feverEndsAtRef.current = 0;
    setFeverEndsAt(0);
  }

  /** Letterbox retracts: celebrate over the new world. Also the skip path. */
  function finishKaibyakuMovie() {
    if (!movieActiveRef.current) return;
    movieActiveRef.current = false;
    movieTimersRef.current.forEach((t) => window.clearTimeout(t));
    movieTimersRef.current = [];
    const preview = moviePreviewRef.current;
    const next = movieNextRef.current;
    const gain = movieGainRef.current;
    movieBgmRef.current?.stop();
    movieBgmRef.current = null;
    if (!movieAppliedRef.current) applyPrestige();
    movieNextRef.current = null;
    setMovie(null);
    if (preview || !next) {
      // Preview curtain call: sparkles over the (unchanged) shop.
      setRaysKey((k) => k + 1);
      sparkleRain(50, 150);
      playGlissando();
      return;
    }
    // 創世の演出: white flash, expanding rings, sparkle deluge.
    setKaibyakuKey((k) => k + 1);
    setMilestone({ key: idRef.current++, text: "🌅饂飩開闢🌅" });
    setRaysKey((k) => k + 1);
    sparkleRain(90, 200);
    burstCoins(28);
    addRing(50, 46, true, 200);
    doughRef.current?.hop(380);
    setShake("lg");
    const newTitle = prestigeTitle(next.prestigeCount);
    addToast(
      "🔮",
      `開闢玉 +${fmt(gain)}個！（全こね ×${prestigeMultiplier(next).toFixed(2)}）`,
      newTitle ? `称号「${newTitle}」— 新しい世界を捏ねよう` : "新しい世界を捏ねよう",
    );
    playGlissando();
    playTone(1047, 0.5, "triangle", 0.08, 1, 0.1);
    vibrate([60, 60, 60, 60, 160]);
  }

  /** Blessings stack: buy `blessingQty` levels at once (price is the
   *  sum of each level's rising cost), effects compound per level. */
  function buyBlessing(upgrade: PrestigeUpgrade) {
    const current = gameRef.current;
    if (!current) return;
    const level = blessingLevel(current, upgrade.id);
    const cost = blessingCost(upgrade, level, blessingQty);
    if ((current.orbs ?? 0) < cost) return;
    const nextLevel = level + blessingQty;
    const next: GameState = {
      ...current,
      orbs: (current.orbs ?? 0) - cost,
      prestigeUpgrades: {
        ...(current.prestigeUpgrades ?? {}),
        [upgrade.id]: nextLevel,
      },
    };
    setGame(next);
    saveMutateRef.current(next);
    addToast(
      upgrade.emoji,
      blessingQty > 1
        ? `加護「${upgrade.name}」×${blessingQty} 重ねた！！`
        : `加護「${upgrade.name}」を授かった！`,
      `Lv.${level} → Lv.${nextLevel}：${blessingEffectText(upgrade, nextLevel)}`,
    );
    if (blessingQty === 100) {
      // A hundred blessings at once: full creation fanfare.
      setMilestone({ key: idRef.current++, text: "🌈加護 ×100！！🌈" });
      setCritFlashKey((k) => k + 1);
      setRaysKey((k) => k + 1);
      setShake("lg");
      sparkleRain(70, 200);
      burstCoins(20);
      doughRef.current?.hop(340);
      vibrate([40, 50, 40, 50, 160]);
    } else if (blessingQty === 10) {
      sparkleRain(55, 140);
      burstCoins(16);
      doughRef.current?.hop(260);
      vibrate([30, 40, 30, 40, 90]);
    } else {
      sparkleRain(40, 120);
      vibrate([30, 40, 90]);
    }
    playGlissando();
  }

  if (saveQuery.isPending || !game) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <div aria-hidden="true" className="pt-safe" />
        {saveQuery.isError ? (
          <div className="px-6 text-center">
            <p className="text-4xl">🍜</p>
            <p className="mt-3 text-[var(--text)]">セーブデータの読み込みに失敗しました。</p>
            <button
              type="button"
              onClick={() => void saveQuery.refetch()}
              className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-bold text-[var(--on-accent)]"
            >
              もう一度試す
            </button>
          </div>
        ) : (
          <p className="text-lg text-[var(--dim)]">生地を準備中… 🍜</p>
        )}
      </div>
    );
  }

  const menu = currentMenu(game);
  const perSec = autoPerSec(game) * autoMultiplier(game) * autoMenuMultiplier(game);
  const power = clickPower(game) * tapMultiplier(game) * tapMenuMultiplier(game);
  const feverMult = feverMultiplierOf(game);
  const critMult = critMultiplierOf(game);
  const menuPrice = menuPriceOf(game, menu);
  const gainOrbs = prestigeGain(game.runEarned ?? 0);
  const nextOrbYen = prestigeYenFor(gainOrbs + 1);
  const toNextOrb = Math.max(0, nextOrbYen - (game.runEarned ?? 0));
  const orbProgressPct = Math.min(
    100,
    (((game.runEarned ?? 0) - prestigeYenFor(gainOrbs)) /
      Math.max(1, nextOrbYen - prestigeYenFor(gainOrbs))) *
      100,
  );
  const title = currentTitle(game.totalBowls);
  const nextTitle = TITLES.find((t) => t.bowls > game.totalBowls);
  const progressPct = Math.min(100, (game.kneadProgress / KNEAD_PER_BALL) * 100);
  const feverActive = feverLeftMs > 0;
  // Live combo boost: applies to taps AND auto equipment while chained.
  const boost = comboMultiplier(combo, comboCapOf(game));
  const totalBoost = boost * (feverActive ? feverMult : 1);
  const effectivePerSec = perSec * totalBoost;
  const yenPerSec = (effectivePerSec / KNEAD_PER_BALL) * menuPrice;
  const boostedPower = power * totalBoost;
  const critPct = Math.round(critChanceOf(game, combo) * 100);
  const toFever = FEVER_EVERY - (combo % FEVER_EVERY);
  const comboGaugePct =
    combo > 0 ? Math.min(100, (comboLeftMs / comboWindowRef.current) * 100) : 0;
  const comboDying = combo >= 10 && comboLeftMs > 0 && comboLeftMs < 380;
  const haloOpacity = feverActive ? 0.95 : combo >= 50 ? 0.92 : combo >= 25 ? 0.78 : combo >= 10 ? 0.52 : combo >= 3 ? 0.3 : 0.14;
  const ambientCount = feverActive || combo >= 25 ? 24 : combo >= 10 ? 18 : 12;
  // Combo heat 0..~1.7 drives the whole stage's rampage level.
  const heat = Math.min(combo / 70, 1.7) + (feverActive ? 0.35 : 0);
  const rumblePx = combo >= 75 ? 5.5 : combo >= 50 ? 4 : combo >= 25 ? 2.6 : 0;
  // Endgame scale: the highest owned tier (大陸 → 星 → 宇宙 → 神話5段)
  // transforms the stage backdrop and the header badge.
  const scaleLevel = SCALE_AUTO_IDS.reduce(
    (level, id, i) => ((game.autoCounts[id] ?? 0) > 0 ? i + 1 : level),
    0,
  );
  const scaleTier = AUTO_UPGRADES.find((u) => u.id === SCALE_AUTO_IDS[scaleLevel - 1]);
  const scaleBadge = scaleTier ? `${scaleTier.emoji} ${scaleTier.name}` : "";

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div aria-hidden="true" className="pt-safe" />

      {/* Status bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/92 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <div className="flex items-baseline gap-2">
            <span
              key={moneyPopKey}
              className={`inline-block text-2xl font-black tabular-nums sm:text-3xl ${moneyPopKey > 0 ? "money-pop" : ""}`}
            >
              {fmtYen(game.money)}
            </span>
            <span className="text-xs font-bold text-[var(--dim)]">売上金</span>
          </div>
          <div className="flex items-center gap-3 text-xs font-bold text-[var(--dim)] sm:text-sm">
            <span className="tabular-nums">
              🤲 {fmtPower(effectivePerSec)} こね/秒
              {totalBoost > 1 && (
                <span className="rainbow-text ml-1 font-black">🔥×{totalBoost.toFixed(2)}</span>
              )}
            </span>
            <span className="tabular-nums">💴 {fmtYen(yenPerSec)}/秒</span>
            <span className="tabular-nums">🍜 累計{fmt(game.totalBowls)}杯</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {(game.prestigeCount ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => setTab("kaibyaku")}
                aria-label={`饂飩開闢 ${game.prestigeCount}回、開闢玉${fmt(game.orbs ?? 0)}個、全こね倍率×${prestigeMultiplier(game).toFixed(2)}。開闢タブを開く`}
                className="rounded-full border-2 border-[#b388ff] bg-[var(--surface)] px-3 py-1 text-xs font-black tabular-nums text-[var(--accent)] shadow-[0_0_12px_rgba(179,136,255,0.55)]"
              >
                🌅開闢×{game.prestigeCount} 🔮{fmt(game.orbs ?? 0)}玉 ×{prestigeMultiplier(game).toFixed(2)}
              </button>
            )}
            {scaleLevel > 0 && (
              <span className="rounded-full border-2 border-[#ffb703] bg-[var(--surface)] px-3 py-1 text-xs font-black text-[var(--accent)] shadow-[0_0_12px_rgba(255,183,3,0.5)]">
                {scaleBadge}
              </span>
            )}
            <span className="rounded-full bg-[var(--accent)] px-3 py-1 text-xs font-black text-[var(--on-accent)]">
              🏅 {title.name}
            </span>
            <button
              type="button"
              aria-label={muted ? "音を出す" : "音を消す"}
              onClick={() => setMuted((m) => !m)}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-sm"
            >
              {muted ? "🔇" : "🔊"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-4 px-4 pb-10 pt-3 lg:grid-cols-[1fr_430px]">
        {/* Dough stage */}
        <section aria-label="捏ね場" className="min-w-0">
          {/* Noren curtain */}
          <div className={`flex overflow-hidden rounded-t-2xl ${combo >= 25 ? "noren-sway" : ""}`} aria-hidden="true">
            {["う", "ど", "ん"].map((ch, i) => (
              <div
                key={ch}
                className="flex flex-1 items-start justify-center bg-[#33526b] pb-5 pt-2 text-2xl font-black text-[#f7efe2]"
                style={{ borderRadius: i === 1 ? "0 0 10px 10px" : "0 0 14px 14px", margin: "0 2px" }}
              >
                {ch}
              </div>
            ))}
          </div>

          <div
            ref={doughAreaRef}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) setShake("");
            }}
            className={`relative overflow-hidden rounded-b-2xl border border-[var(--border)] bg-[var(--surface)] ${
              shake === "lg" ? "shake-lg" : shake === "sm" && rumblePx === 0 ? "shake-sm" : ""
            } ${feverActive ? "fever-frame" : ""} ${rumblePx > 0 ? "heat-rumble" : ""}`}
            style={
              {
                height: "min(52vh, 430px)",
                minHeight: 320,
                "--rumble": `${rumblePx}px`,
              } as React.CSSProperties
            }
          >
            {/* Rainbow tint washing the whole stage as the combo heats up */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-opacity duration-500"
              style={{
                opacity: Math.min(0.05 + heat * 0.24, 0.52),
                background:
                  "radial-gradient(circle at 50% 42%, rgba(255,233,61,0.55), rgba(255,122,200,0.32) 42%, rgba(76,201,240,0.28) 68%, transparent 88%)",
              }}
            />
            {/* Endgame scale backdrop: 大陸 → 星 → 宇宙 */}
            {scaleLevel > 0 && <ScaleBackdrop level={scaleLevel} />}
            {/* Ambient star dust, always twinkling */}
            {AMBIENT_SPARKLES.slice(0, ambientCount).map((s, i) => (
              <span
                key={i}
                aria-hidden="true"
                className="twinkle pointer-events-none absolute leading-none"
                style={{
                  left: `${s.x}%`,
                  top: `${s.y}%`,
                  fontSize: s.size * (1 + heat * 0.75),
                  color: s.color,
                  animationDelay: `${s.delay}s`,
                  animationDuration: `${s.duration / (1 + heat * 1.1)}s`,
                }}
              >
                {s.glyph}
              </span>
            ))}
            {/* Rotating rainbow halo behind the dough */}
            <div
              aria-hidden="true"
              className="rainbow-halo pointer-events-none absolute left-1/2 top-[46%] aspect-square w-[min(96vw,470px)] rounded-full"
              style={{ opacity: haloOpacity }}
            />
            {/* Speed lines spinning faster as the combo rampages */}
            <div
              aria-hidden="true"
              className="speed-lines pointer-events-none absolute left-1/2 top-[46%] aspect-square w-[min(115vw,600px)] rounded-full"
              style={{
                opacity: combo >= 10 ? Math.min(0.16 + heat * 0.42, 0.85) : 0,
                animationDuration: `${Math.max(1.6, 9 - heat * 4.4)}s`,
              }}
            />
            {/* Rainbow vignette throbbing at the edges */}
            {combo >= 25 && (
              <div
                aria-hidden="true"
                className="rainbow-vignette pointer-events-none absolute inset-0 z-[6]"
                style={{ "--vig": Math.min(0.35 + heat * 0.4, 0.95) } as React.CSSProperties}
              />
            )}
            {/* Sunburst rays on crit / fever */}
            {raysKey > 0 && (
              <div
                key={raysKey}
                aria-hidden="true"
                className="starburst-rays pointer-events-none absolute left-1/2 top-[46%] z-[5] aspect-square w-[min(110vw,560px)] rounded-full"
              />
            )}
            {/* Golden flash on a crit */}
            {critFlashKey > 0 && (
              <div
                key={critFlashKey}
                aria-hidden="true"
                className="crit-flash pointer-events-none absolute inset-0 z-10"
              />
            )}
            {/* 饂飩開闢: the old world whites out, a new one rings outward */}
            {kaibyakuKey > 0 && (
              <div key={kaibyakuKey} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[25]">
                <div className="kaibyaku-flash absolute inset-0" />
                <div className="kaibyaku-ring absolute left-1/2 top-[46%] aspect-square w-[min(120vw,640px)] rounded-full border-4 border-white" />
                <div
                  className="kaibyaku-ring absolute left-1/2 top-[46%] aspect-square w-[min(120vw,640px)] rounded-full border-[3px] border-[#ffd34d]"
                  style={{ animationDelay: "0.18s" }}
                />
              </div>
            )}
            {/* Wooden board */}
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-[68%] h-24 w-[82%] -translate-x-1/2 rounded-[50%] bg-[#c99a5e] shadow-inner"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(90deg, rgba(122,74,33,0.16) 0 2px, transparent 2px 46px)",
              }}
            />
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-[74%] h-16 w-[70%] -translate-x-1/2 rounded-[50%] bg-black/10 blur-md"
            />

            {/* The dough: a real soft-body you can press, drag, squeeze
                with two fingers, and flick across the board. */}
            <div
              className="absolute inset-0 z-[4]"
            >
              <DoughStage
                ref={doughRef}
                mood={critFace ? "crit" : combo >= 10 || feverActive ? "excited" : "normal"}
                heat={heat}
                fever={feverActive}
                autoPerSec={perSec}
                ariaLabel={`生地を捏ねる（タップ・ドラッグ・長押し、現在のコンボブースト込みで1回${fmtPower(boostedPower)}こね）`}
                onKnead={kneadAt}
                onDrag={onDoughDrag}
              />
            </div>

            {/* Serving bowl */}
            <div className="pointer-events-none absolute bottom-3 right-3 z-[7] w-28 sm:w-32" aria-hidden="true">
              <div key={bowlPopKey} className={bowlPopKey > 0 ? "bowl-pop" : ""}>
                <BowlSvg menu={menu} />
              </div>
              <p className="mt-0.5 text-center text-[11px] font-black text-[var(--dim)]">
                {menu.name} {fmtYen(menuPrice)}
              </p>
            </div>

            {/* Impact rings: bright core + delayed rainbow echo */}
            {rings.map((r) => (
              <span
                key={r.id}
                aria-hidden="true"
                className={`impact-ring pointer-events-none absolute z-10 rounded-full ${
                  r.crit ? "border-4" : "border-[3px]"
                }`}
                style={{
                  left: `${r.x}%`,
                  top: `${r.y}%`,
                  width: r.size,
                  height: r.size,
                  borderColor: r.color,
                  boxShadow: `0 0 14px ${r.color}`,
                  animationDelay: `${r.delay}s`,
                }}
              />
            ))}

            {/* Sparkles raining over the whole stage */}
            {rain.map((r) => (
              <span
                key={r.id}
                aria-hidden="true"
                className="sparkle-rain pointer-events-none absolute top-0 z-[15] leading-none"
                style={
                  {
                    left: `${r.x}%`,
                    fontSize: r.size,
                    color: r.color,
                    animationDelay: `${r.delay}s`,
                    animationDuration: `${r.duration}s`,
                    "--sway": `${r.sway}px`,
                  } as React.CSSProperties
                }
              >
                {r.glyph}
              </span>
            ))}

            {/* Flour & sparkle particles */}
            {particles.map((p) =>
              p.shape !== "dot" ? (
                <span
                  key={p.id}
                  aria-hidden="true"
                  className="flour-particle pointer-events-none absolute z-10 leading-none"
                  style={
                    {
                      left: `${p.x}%`,
                      top: `${p.y}%`,
                      fontSize: p.size,
                      color: p.color,
                      textShadow: `0 0 8px ${p.color}`,
                      "--dx": `${p.dx}px`,
                      "--dy": `${p.dy}px`,
                      "--rot": `${p.rot}deg`,
                    } as React.CSSProperties
                  }
                >
                  {p.shape === "star" ? "✦" : "✧"}
                </span>
              ) : (
                <span
                  key={p.id}
                  aria-hidden="true"
                  className="flour-particle pointer-events-none absolute z-10 rounded-full shadow"
                  style={
                    {
                      left: `${p.x}%`,
                      top: `${p.y}%`,
                      width: p.size,
                      height: p.size,
                      backgroundColor: p.color,
                      boxShadow: `0 0 10px ${p.color}`,
                      "--dx": `${p.dx}px`,
                      "--dy": `${p.dy}px`,
                      "--rot": `${p.rot}deg`,
                    } as React.CSSProperties
                  }
                />
              ),
            )}

            {/* Coins bursting from the served bowl */}
            {coins.map((c) => (
              <span
                key={c.id}
                aria-hidden="true"
                className="coin-burst pointer-events-none absolute z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#d97706] bg-[#ffd34d] text-[13px] font-black text-[#92400e] shadow"
                style={
                  {
                    left: "87%",
                    top: "79%",
                    animationDelay: `${c.delay}s`,
                    "--dx": `${c.dx}px`,
                    "--dy": `${c.dy}px`,
                  } as React.CSSProperties
                }
              >
                ¥
              </span>
            ))}

            {/* Floating numbers */}
            {popups.map((p) => (
              <span
                key={p.id}
                aria-hidden="true"
                className={`float-up pointer-events-none absolute z-20 whitespace-nowrap font-black tabular-nums ${
                  p.kind === "crit"
                    ? "rainbow-text"
                    : p.kind === "yen"
                      ? "text-[var(--green)]"
                      : feverActive || combo >= 25
                        ? "rainbow-text"
                        : combo >= 10
                          ? "text-[var(--pink)]"
                          : "text-[var(--accent)]"
                }`}
                style={
                  {
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    fontSize: `${(p.kind === "crit" ? 2.35 : p.kind === "yen" ? 1.7 : 1.3) * p.scale}rem`,
                    lineHeight: 1.05,
                    "--rot": `${p.rot}deg`,
                    textShadow:
                      p.kind === "crit" || feverActive || combo >= 25
                        ? undefined
                        : "0 1px 0 var(--surface), 0 -1px 0 var(--surface), 1px 0 0 var(--surface), -1px 0 0 var(--surface)",
                  } as React.CSSProperties
                }
              >
                {p.text}
              </span>
            ))}

            <p className="pointer-events-none absolute left-3 top-3 z-20 rounded-full bg-[var(--surface-alt)] px-3 py-1 text-xs font-black text-[var(--accent)]">
              🤲 押して・引っぱって捏ねよう！2本指でもOK
            </p>

            {/* Fever banner */}
            {feverBannerKey > 0 && (
              <div
                key={feverBannerKey}
                aria-hidden="true"
                className="fever-banner pointer-events-none absolute left-1/2 top-[38%] z-30 whitespace-nowrap text-center"
              >
                <span className="rainbow-text block text-4xl font-black sm:text-5xl">
                  ✨キラキラフィーバー✨
                </span>
                <span className="mt-1 block text-lg font-black text-[var(--accent)]" style={{ textShadow: "1px 1px 0 var(--surface), -1px -1px 0 var(--surface)" }}>
                  ブーストに重ねて さらに×{feverMult}！！{feverDurationMs > FEVER_MS ? `（銀河ぶっかけで${feverDurationMs / 1000}秒！）` : ""}
                </span>
              </div>
            )}

            {/* Combo milestone banner */}
            {milestone && (
              <div
                key={milestone.key}
                aria-hidden="true"
                className="fever-banner pointer-events-none absolute left-1/2 top-[30%] z-30 whitespace-nowrap text-center"
              >
                <span className="rainbow-text block text-4xl font-black sm:text-6xl">
                  {milestone.text}
                </span>
              </div>
            )}

            {/* Fever countdown */}
            {feverActive && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-4 bottom-3 z-20">
                <p className="rainbow-text text-center text-sm font-black">
                  ✨フィーバー中 ブースト×{boost.toFixed(2)} ×{feverMult} ＝ こね×{totalBoost.toFixed(2)}✨
                </p>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-black/15">
                  <div
                    className="rainbow-bar h-full rounded-full"
                    style={{ width: `${Math.min(100, (feverLeftMs / feverDurationMs) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Combo meter */}
            {combo >= 3 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-2 z-20 text-right"
                style={{ transform: `rotate(-4deg) scale(${comboInfo(combo).scale})`, transformOrigin: "top right" }}
              >
                <div className={combo >= 25 ? "combo-shake" : ""}>
                <span
                  key={combo}
                  className={`combo-pop block text-[26px] font-black tabular-nums leading-none ${
                    combo >= 25 || feverActive ? "rainbow-text" : ""
                  }`}
                  style={
                    combo >= 25 || feverActive
                      ? undefined
                      : {
                          color: comboInfo(combo).color,
                          textShadow:
                            "2px 2px 0 var(--surface), -1px -1px 0 var(--surface), 1px -1px 0 var(--surface), -1px 1px 0 var(--surface)",
                        }
                  }
                >
                  {combo >= 25 ? "✨" : combo >= 10 ? "✦" : ""}
                  {combo} COMBO
                </span>
                {comboInfo(combo).label && (
                  <span
                    className={`mt-0.5 block text-sm font-black ${combo >= 25 ? "rainbow-text" : ""}`}
                    style={combo >= 25 ? undefined : { color: comboInfo(combo).color }}
                  >
                    {comboInfo(combo).label}
                  </span>
                )}
                {/* The boost itself, ticking up +0.04 every tap */}
                <span
                  key={`boost-${combo}`}
                  className={`combo-pop mt-0.5 block text-lg font-black tabular-nums leading-tight ${
                    combo >= 10 || feverActive ? "rainbow-text" : "text-[var(--pink)]"
                  }`}
                  style={
                    combo >= 10 || feverActive
                      ? undefined
                      : { textShadow: "1.5px 1.5px 0 var(--surface), -1px -1px 0 var(--surface)" }
                  }
                >
                  🔥こね ×{totalBoost.toFixed(2)}
                </span>
                <span
                  className="block text-[11px] font-black tabular-nums text-[var(--dim)]"
                  style={{ textShadow: "1px 1px 0 var(--surface)" }}
                >
                  会心率 {critPct}%{toFever <= 10 && !feverActive ? `・あと${toFever}でフィーバー✨` : ""}
                </span>
                {/* Survival gauge: drains in real time, screams when dying */}
                <div
                  className={`ml-auto mt-1 h-2 w-32 overflow-hidden rounded-full bg-black/25 ${
                    comboDying ? "boost-danger" : ""
                  }`}
                >
                  <div
                    className={`h-full rounded-full ${comboDying ? "bg-[#ff2e4d]" : "rainbow-bar"}`}
                    style={{ width: `${comboGaugePct}%` }}
                  />
                </div>
                {comboDying && (
                  <span className="boost-danger mt-0.5 block text-xs font-black text-[#ff2e4d]" style={{ textShadow: "1px 1px 0 var(--surface)" }}>
                    ⚠️切れる！連打！！
                  </span>
                )}
                </div>
              </div>
            )}
          </div>

          {/* Progress to next ball */}
          <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-black">
                次の1玉まで{" "}
                <span className="tabular-nums text-[var(--accent)]">
                  {game.kneadProgress.toFixed(game.kneadProgress % 1 === 0 ? 0 : 1)} / {KNEAD_PER_BALL} こね
                </span>
              </p>
              <p className="text-xs font-bold text-[var(--dim)] tabular-nums">
                1タップ{" "}
                <span className={totalBoost > 1 ? "rainbow-text text-sm font-black" : "font-black text-[var(--accent)]"}>
                  +{fmtPower(boostedPower)} こね
                </span>
                {totalBoost > 1 && <>（ブースト×{totalBoost.toFixed(2)}）</>}
              </p>
            </div>
            <div
              className="mt-2 h-4 overflow-hidden rounded-full bg-[var(--surface-alt)]"
              role="progressbar"
              aria-label="次の1玉までの進み具合"
              aria-valuemin={0}
              aria-valuemax={KNEAD_PER_BALL}
              aria-valuenow={Math.floor(game.kneadProgress)}
            >
              <div
                className={`rainbow-bar h-full rounded-full transition-[width] duration-100 ${
                  progressPct >= 80 ? "progress-glow" : ""
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-black tabular-nums">
              <span className={combo > 0 ? "rainbow-text" : "text-[var(--dim)]"}>
                🔥 コンボブースト ×{boost.toFixed(2)}
                {feverActive && ` ×フィーバー${feverMult}`}
              </span>
              <span className="text-[#d97706]">✦ 会心率 {critPct}%（×{critMult}）</span>
              <span className="text-[var(--dim)]">🏆 自己ベスト {fmt(game.bestCombo ?? 0)} COMBO</span>
              {combo > 0 && (
                <span className={toFever <= 10 ? "animate-pulse text-[var(--pink)]" : "text-[var(--dim)]"}>
                  ✨ フィーバーまであと{toFever}コンボ
                </span>
              )}
            </div>
            <p className="mt-2 text-xs font-bold text-[var(--dim)]">
              {KNEAD_PER_BALL}こねで1玉完成 → 茹でて{menu.name}として提供、{fmtYen(menuPrice)}の売上！
              連打でコンボが伸びるほど<span className="rainbow-text font-black">こね量がブースト</span>
              （10コンボで×1.4、25で×2、50で×3、100で×5、最大×{(1 + comboCapOf(game) * 0.04).toFixed(0)}
              {menu.id === "niji" ? "＝虹色うどんの効果！" : ""}）。タップだけじゃなく自動設備も全部加速！
              会心率も上がる。ただしゲージが切れるとブースト消滅…20コンボ以上なら
              <span className="text-[var(--green)]">コンボ清算ボーナス</span>がもらえる。
              {FEVER_EVERY}コンボごとに<span className="rainbow-text font-black">✨キラキラフィーバー（さらに×{feverMult}）</span>突入！
              生地は物理演算：押す・こする・両手で挟む・弾き飛ばす、全部できます。
              設備を極めると🗺️<span className="rainbow-text font-black">うどん大陸</span>→🪐<span className="rainbow-text font-black">うどんの星</span>→🌌<span className="rainbow-text font-black">うどん宇宙</span>
              へ規模が跳ね上がり、その先は⛩️高天原→🙏八百万→🏝️国産み→🌪️混沌饂飩→🌞<span className="rainbow-text font-black">饂飩創世神</span>
              と神話の領域へ。捏ね場の景色そのものが変わります。
              メニューは単価だけでなく効果つき：すだちでコンボ持続、きつねで設備加速、明太ピンクで会心率アップ、
              虹色でブースト上限×16、銀河ぶっかけでフィーバー延長、ブラックホールで留守中も吸い込み、
              最終メニュー🌅開闢うどんは開闢回数で単価が伸びる。
              そして売上{fmtYen(PRESTIGE_BASE_YEN)}を超えたら<span className="rainbow-text font-black">🌅饂飩開闢</span>：
              世界をリセットして開闢玉🔮を授かり、全こね量が永久に加速する転生が待っています。
            </p>
          </div>

          <p className="mt-2 text-right text-[11px] font-bold text-[var(--dim)]" role="status">
            {saveError
              ? "⚠️ セーブに失敗しました（自動で再試行します）"
              : savedAt
                ? `💾 セーブ済み ${new Date(savedAt).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}`
                : "💾 自動セーブされます"}
          </p>
        </section>

        {/* Shop / menu / achievements */}
        <section aria-label="お店メニュー" className="min-w-0">
          <div className="flex gap-2" role="tablist" aria-label="表示切り替え">
            {(
              [
                ["upgrades", "🔨 強化"],
                ["menu", "📋 メニュー"],
                ["achievements", "🏅 実績"],
                ["kaibyaku", gainOrbs >= 1 ? "🌅 開闢！" : "🌅 開闢"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex-1 whitespace-nowrap rounded-full px-1 py-2 text-sm font-black transition-colors sm:text-base ${
                  tab === id
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "upgrades" && (
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="shrink-0 font-black">自動で捏ねる設備</h2>
                <div className="flex overflow-hidden rounded-full border border-[var(--border)]" aria-label="購入個数">
                  {([1, 10, 100, 1000] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      aria-pressed={buyQty === q}
                      aria-label={`${q}個ずつ買う`}
                      onClick={() => setBuyQty(q)}
                      className={`px-2 py-1 text-sm font-black tabular-nums sm:px-3 ${
                        buyQty === q
                          ? q === 1000
                            ? "rainbow-bar text-white shadow-[inset_0_0_0_2px_rgba(255,255,255,0.65),0_0_14px_rgba(255,122,200,0.8)] [text-shadow:0_1px_3px_rgba(0,0,0,0.55)]"
                            : q === 100
                              ? "bg-[linear-gradient(92deg,#ff5964,#ffb703,#6ee86e,#4cc9f0,#b388ff)] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.45)]"
                              : "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface)] text-[var(--dim)]"
                      }`}
                    >
                      ×{q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Click power */}
              <ShopRow
                emoji="💪"
                name={`腕力アップ Lv.${game.clickLevel}`}
                desc={`タップのこね量アップ（現在 +${fmtPower(power)}／タップ${tapMultiplier(game) > 1 ? `、開闢倍率×${tapMultiplier(game).toFixed(2)}込み` : ""}）`}
                badge={game.clickLevel > 0 ? `Lv.${game.clickLevel}` : undefined}
                cost={clickUpgradeCost(game.clickLevel)}
                affordable={game.money >= clickUpgradeCost(game.clickLevel)}
                onBuy={buyClickUpgrade}
                buyLabel={`腕力アップを買う（${fmtYen(clickUpgradeCost(game.clickLevel))}）`}
              />

              {AUTO_UPGRADES.map((u) => {
                const owned = game.autoCounts[u.id] ?? 0;
                const cost = autoCost(u, owned, buyQty);
                return (
                  <ShopRow
                    key={u.id}
                    emoji={u.emoji}
                    name={u.name}
                    desc={`${u.desc}（+${fmt(u.perSec * autoMultiplier(game))}こね/秒${owned > 0 ? `、合計+${fmt(u.perSec * autoMultiplier(game) * owned)}/秒` : ""}${buyQty > 1 ? `、×${buyQty}で+${fmt(u.perSec * autoMultiplier(game) * buyQty)}/秒` : ""}）`}
                    badge={owned > 0 ? `×${owned.toLocaleString("ja-JP")}` : undefined}
                    epic={(SCALE_AUTO_IDS as readonly string[]).includes(u.id)}
                    cost={cost}
                    affordable={game.money >= cost}
                    onBuy={() => buyAuto(u.id)}
                    buyLabel={`${u.name}を${buyQty}個買う（${fmtYen(cost)}）`}
                  />
                );
              })}
            </div>
          )}

          {tab === "menu" && (
            <div className="mt-3 space-y-2">
              <h2 className="font-black">提供メニュー（単価・効果アップ）</h2>
              <p className="text-xs font-bold text-[var(--dim)]">
                効果はそのメニューを提供している間だけ効きます。単価だけでなく、自分の捏ね方に合う一杯を選ぼう。
              </p>
              {MENUS.map((m) => {
                const unlocked = game.unlockedMenus.includes(m.id);
                const isCurrent = game.currentMenu === m.id;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center gap-3 rounded-2xl border px-3 py-3 ${
                      isCurrent
                        ? "border-[var(--pink)] bg-[var(--surface)]"
                        : "border-[var(--border)] bg-[var(--surface)]"
                    } ${unlocked ? "" : "opacity-80"}`}
                  >
                    <span className="text-3xl" aria-hidden="true">{unlocked ? m.emoji : "🔒"}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-black">
                        {m.name}{" "}
                        <span className="tabular-nums text-[var(--green)]">{fmtYen(menuPriceOf(game, m))}/杯</span>
                      </p>
                      <p className="text-xs font-bold text-[var(--dim)]">{m.desc}</p>
                      {m.effect && (
                        <p className="text-xs font-black text-[var(--pink)]">✦効果：{m.effect}</p>
                      )}
                    </div>
                    {isCurrent ? (
                      <span className="shrink-0 rounded-full bg-[var(--pink)] px-3 py-1.5 text-sm font-black text-white">
                        提供中
                      </span>
                    ) : unlocked ? (
                      <button
                        type="button"
                        onClick={() => selectMenu(m.id)}
                        aria-label={`${m.name}を提供する`}
                        className="shrink-0 rounded-full border border-[var(--accent)] px-3 py-1.5 text-sm font-black text-[var(--accent)]"
                      >
                        これを提供
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => unlockMenu(m)}
                        disabled={game.money < m.unlockCost}
                        aria-label={`${m.name}を解放する（${fmtYen(m.unlockCost)}）`}
                        className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-1.5 text-sm font-black tabular-nums text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        解放 {fmtYen(m.unlockCost)}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === "kaibyaku" && (
            <div className="mt-3 space-y-3">
              {/* 饂飩開闢 panel */}
              <div
                className="rounded-2xl border-2 border-[#b388ff] px-4 py-4 shadow-[0_0_22px_rgba(179,136,255,0.45)]"
                style={{
                  backgroundImage:
                    "linear-gradient(120deg, rgba(255,122,200,0.18), rgba(179,136,255,0.20) 45%, rgba(76,201,240,0.18)), linear-gradient(var(--surface), var(--surface))",
                }}
              >
                <h2 className="rainbow-text text-2xl font-black">🌅 饂飩開闢 🌅</h2>
                <p className="mt-1 text-sm font-bold text-[var(--dim)]">
                  うどん宇宙を一度ほどき、最初から捏ね直す転生の儀式。
                  売上金・設備・腕力・メニューは消える代わりに
                  <span className="font-black text-[var(--accent)]">開闢玉🔮</span>を授かり、
                  玉1個ごとに<span className="rainbow-text font-black">全てのこね量が永久に+5%</span>される。
                  玉を使っても倍率は下がらない。
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm font-bold tabular-nums">
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">開闢回数</dt><dd>{fmt(game.prestigeCount ?? 0)}回{prestigeTitle(game.prestigeCount ?? 0) ? `（${prestigeTitle(game.prestigeCount ?? 0)}）` : ""}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">開闢玉</dt><dd>🔮{fmt(game.orbs ?? 0)}個</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">累計獲得玉</dt><dd>🔮{fmt(game.totalOrbs ?? 0)}個</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">開闢倍率</dt><dd className="rainbow-text font-black">×{prestigeMultiplier(game).toFixed(2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">今回の売上</dt><dd>{fmtYen(game.runEarned ?? 0)}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">今開闢すると</dt><dd className="font-black text-[var(--accent)]">🔮+{fmt(gainOrbs)}個</dd></div>
                </dl>
                <div
                  className="mt-3 h-3.5 overflow-hidden rounded-full bg-black/15"
                  role="progressbar"
                  aria-label="次の開闢玉までの進み具合"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.floor(orbProgressPct)}
                >
                  <div className="rainbow-bar h-full rounded-full transition-[width] duration-300" style={{ width: `${orbProgressPct}%` }} />
                </div>
                <p className="mt-1 text-xs font-bold tabular-nums text-[var(--dim)]">
                  {gainOrbs >= 1
                    ? `あと${fmtYen(toNextOrb)}売れば 🔮+${fmt(gainOrbs + 1)}個（開闢後の倍率 ×${(1 + ((game.totalOrbs ?? 0) + gainOrbs) * 0.05).toFixed(2)}）`
                    : `今回の売上が${fmtYen(PRESTIGE_BASE_YEN)}に達すると最初の開闢玉が授かる（あと${fmtYen(toNextOrb)}）`}
                </p>
                <button
                  type="button"
                  disabled={gainOrbs < 1}
                  onClick={() => setConfirmPrestige(true)}
                  aria-label={gainOrbs >= 1 ? `饂飩開闢する（開闢玉${fmt(gainOrbs)}個獲得）` : "饂飩開闢はまだできない"}
                  className="mt-3 w-full rounded-full bg-[var(--accent)] py-3 text-lg font-black text-[var(--on-accent)] shadow-lg transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  {gainOrbs >= 1 ? `🌅 饂飩開闢する（🔮+${fmt(gainOrbs)}個）` : "🌅 まだ世界は捏ね足りない"}
                </button>
                <p className="mt-2 text-xs font-bold text-[var(--dim)]">
                  残るもの：開闢玉・加護・実績・称号・累計記録・自己ベストコンボ。
                  消えるもの：売上金・設備・腕力Lv・メニュー解放。
                </p>
                <button
                  type="button"
                  onClick={previewPrestigeMovie}
                  aria-label="開闢ムービーをプレビュー再生する（世界は消えません）"
                  className="mt-3 w-full rounded-full border-2 border-[#b388ff] bg-black/25 py-2.5 font-black text-white shadow-[0_0_16px_rgba(179,136,255,0.45)] transition-transform active:scale-[0.98]"
                  style={{
                    backgroundImage:
                      "linear-gradient(100deg, rgba(26,11,51,0.92), rgba(58,24,102,0.92) 55%, rgba(11,6,32,0.92))",
                  }}
                >
                  🎬 開闢ムービーを見る
                </button>
              </div>

              {/* Permanent blessings: stackable, bulk-buyable */}
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-black">🔮 開闢の加護（永続・重ねがけ可）</h2>
                <div className="flex shrink-0 overflow-hidden rounded-full border border-[var(--border)]" aria-label="加護の購入レベル数">
                  {([1, 10, 100] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      aria-pressed={blessingQty === q}
                      aria-label={`加護を${q}レベルずつ買う`}
                      onClick={() => setBlessingQty(q)}
                      className={`px-2 py-1 text-sm font-black tabular-nums sm:px-3 ${
                        blessingQty === q
                          ? q === 100
                            ? "rainbow-bar text-white shadow-[inset_0_0_0_2px_rgba(255,255,255,0.65),0_0_14px_rgba(255,122,200,0.8)] [text-shadow:0_1px_3px_rgba(0,0,0,0.55)]"
                            : q === 10
                              ? "bg-[linear-gradient(92deg,#ff5964,#ffb703,#6ee86e,#4cc9f0,#b388ff)] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.45)]"
                              : "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface)] text-[var(--dim)]"
                      }`}
                    >
                      ×{q}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs font-bold text-[var(--dim)]">
                同じ加護を何重にも授かれる。重ねるごとに価格は上がり、効果も重なる（倍率系は累乗、加算系は加算）。価格は{blessingQty > 1 ? `${blessingQty}レベル分の合計` : "次の1レベル分"}。
              </p>
              <div className="space-y-2">
                {PRESTIGE_UPGRADES.map((u) => {
                  const level = blessingLevel(game, u.id);
                  const owned = level > 0;
                  const cost = blessingCost(u, level, blessingQty);
                  const affordable = (game.orbs ?? 0) >= cost;
                  return (
                    <div
                      key={u.id}
                      className={`flex items-center gap-3 rounded-2xl px-3 py-3 ${
                        owned
                          ? "border-2 border-[#ffb703] shadow-[0_0_14px_rgba(255,183,3,0.4)]"
                          : "border border-[var(--border)] bg-[var(--surface)]"
                      }`}
                      style={
                        owned
                          ? {
                              backgroundImage:
                                "linear-gradient(100deg, rgba(255,183,3,0.16), rgba(255,122,200,0.12)), linear-gradient(var(--surface), var(--surface))",
                            }
                          : undefined
                      }
                    >
                      <span className="text-3xl" aria-hidden="true">{owned ? u.emoji : "🔒"}</span>
                      <div className="min-w-0 flex-1">
                        <p className={`font-black ${owned ? "rainbow-text" : ""}`}>
                          {u.name}
                          {owned && (
                            <span className="ml-2 rounded-full bg-[#ffb703] px-2 py-0.5 align-middle text-xs font-black text-[#5c3d00]">
                              Lv.{level.toLocaleString("ja-JP")}
                            </span>
                          )}
                        </p>
                        <p className="text-xs font-bold text-[var(--dim)]">{u.desc}</p>
                        {owned && (
                          <p className="text-xs font-black tabular-nums text-[var(--accent)]">
                            現在：{blessingEffectText(u, level)}
                            {blessingQty > 1 && ` → Lv.${(level + blessingQty).toLocaleString("ja-JP")}で${blessingEffectText(u, level + blessingQty)}`}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => buyBlessing(u)}
                        disabled={!affordable}
                        aria-label={`加護「${u.name}」を${blessingQty}レベル授かる（開闢玉${fmt(cost)}個、Lv.${level}からLv.${level + blessingQty}へ）`}
                        className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-2 text-sm font-black tabular-nums text-[var(--on-accent)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        🔮{fmt(cost)}個{blessingQty > 1 ? ` ×${blessingQty}` : ""}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "achievements" && (
            <div className="mt-3 space-y-3">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                <p className="font-black">
                  🏅 現在の称号：{title.name}
                </p>
                {nextTitle ? (
                  <p className="mt-1 text-sm font-bold text-[var(--dim)] tabular-nums">
                    次の称号「{nextTitle.name}」まであと{fmt(nextTitle.bowls - game.totalBowls)}杯
                    （{fmt(game.totalBowls)} / {fmt(nextTitle.bowls)}杯）
                  </p>
                ) : (
                  <p className="mt-1 text-sm font-bold text-[var(--dim)]">最高位の称号に到達しています！</p>
                )}
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm font-bold tabular-nums">
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">累計提供</dt><dd>{fmt(game.totalBowls)}杯</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">累計売上</dt><dd>{fmtYen(game.totalEarned)}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">タップ数</dt><dd>{fmt(game.totalClicks)}回</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">総こね量</dt><dd>{fmt(game.totalKnead)}</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">最高コンボ</dt><dd>🔥{fmt(game.bestCombo ?? 0)} COMBO（×{comboMultiplier(game.bestCombo ?? 0, comboCapOf(game)).toFixed(1)}）</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">饂飩開闢</dt><dd>🌅{fmt(game.prestigeCount ?? 0)}回</dd></div>
                  <div className="flex justify-between"><dt className="text-[var(--dim)]">開闢玉（累計）</dt><dd>🔮{fmt(game.totalOrbs ?? 0)}個 ×{prestigeMultiplier(game).toFixed(2)}</dd></div>
                </dl>
              </div>

              <h2 className="font-black">実績</h2>
              <div className="space-y-2">
                {ACHIEVEMENTS.map((a) => {
                  const done = a.check(game);
                  return (
                    <div
                      key={a.id}
                      className={`flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 ${
                        done ? "" : "opacity-45 grayscale"
                      }`}
                    >
                      <span className="text-2xl" aria-hidden="true">{done ? a.emoji : "🔒"}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-black">{a.name}</p>
                        <p className="text-xs font-bold text-[var(--dim)]">{a.desc}</p>
                      </div>
                      {done && <span className="font-black text-[var(--green)]">達成！</span>}
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                <p className="font-black">最初からやり直す</p>
                <p className="mt-1 text-xs font-bold text-[var(--dim)]">
                  売上・設備・メニュー・実績・開闢玉と加護まで、すべて消えます。
                  世界を捏ね直すだけなら「🌅開闢」タブの饂飩開闢をどうぞ。
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="mt-2 rounded-full border border-[var(--pink)] px-4 py-1.5 font-black text-[var(--pink)]"
                >
                  🗑️ リセットする
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Toasts */}
      <div className="pointer-events-none fixed inset-x-0 bottom-safe-offset-4 z-30 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="toast-in flex items-center gap-3 rounded-2xl bg-[var(--accent)] px-4 py-2.5 text-[var(--on-accent)] shadow-lg"
          >
            <span className="text-2xl" aria-hidden="true">{t.emoji}</span>
            <span>
              <span className="block font-black leading-tight">{t.title}</span>
              <span className="block text-xs font-bold opacity-85">{t.desc}</span>
            </span>
          </div>
        ))}
      </div>

      {/* Offline report modal */}
      {offline && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 px-4" role="dialog" aria-modal="true" aria-label="留守中の報告">
          <div className="toast-in w-full max-w-sm rounded-3xl bg-[var(--surface)] px-6 py-6 text-center shadow-xl">
            <p className="text-5xl" aria-hidden="true">🍜</p>
            <h2 className="mt-2 text-xl font-black">おかえりなさい！</h2>
            <p className="mt-2 font-bold text-[var(--dim)]">
              留守の約{offline.minutes >= 60 ? `${Math.floor(offline.minutes / 60)}時間${offline.minutes % 60}分` : `${offline.minutes}分`}の間に、
              弟子たちが頑張って
            </p>
            <p className="mt-3 text-2xl font-black tabular-nums">
              {fmt(offline.bowls)}杯 提供して {fmtYen(offline.earned)}
            </p>
            <p className="mt-1 text-xs font-bold text-[var(--dim)]">（留守中は効率50%・最大8時間分）</p>
            <button
              type="button"
              onClick={() => setOffline(null)}
              className="mt-5 w-full rounded-full bg-[var(--accent)] py-3 font-black text-[var(--on-accent)]"
            >
              ありがとう！捏ねるぞ
            </button>
          </div>
        </div>
      )}

      {/* 饂飩開闢 confirm modal */}
      {confirmPrestige && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 px-4" role="dialog" aria-modal="true" aria-label="饂飩開闢の確認">
          <div
            className="toast-in w-full max-w-sm rounded-3xl border-2 border-[#b388ff] px-6 py-6 text-center shadow-[0_0_36px_rgba(179,136,255,0.65)]"
            style={{
              backgroundImage:
                "linear-gradient(130deg, rgba(255,122,200,0.22), rgba(179,136,255,0.24) 50%, rgba(76,201,240,0.22)), linear-gradient(var(--surface), var(--surface))",
            }}
          >
            <p className="text-5xl" aria-hidden="true">🌅</p>
            <h2 className="rainbow-text mt-2 text-2xl font-black">饂飩開闢</h2>
            <p className="mt-2 font-bold text-[var(--dim)] tabular-nums">
              今回の売上{fmtYen(game.runEarned ?? 0)}の世界をほどき、
              最初から捏ね直します。
            </p>
            <p className="mt-3 text-2xl font-black tabular-nums">
              🔮 開闢玉 +{fmt(gainOrbs)}個
            </p>
            <p className="mt-1 font-bold tabular-nums text-[var(--dim)]">
              全こね倍率 ×{prestigeMultiplier(game).toFixed(2)} →{" "}
              <span className="rainbow-text font-black">
                ×{(1 + ((game.totalOrbs ?? 0) + gainOrbs) * 0.05).toFixed(2)}
              </span>
              （永久）
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-left text-xs font-bold">
              <div className="rounded-xl bg-black/10 px-3 py-2">
                <p className="font-black text-[var(--pink)]">消えるもの</p>
                <p className="mt-1 text-[var(--dim)]">売上金 {fmtYen(game.money)}<br />設備・腕力Lv・メニュー</p>
              </div>
              <div className="rounded-xl bg-black/10 px-3 py-2">
                <p className="font-black text-[var(--green)]">残るもの</p>
                <p className="mt-1 text-[var(--dim)]">開闢玉・加護<br />実績・称号・累計記録</p>
              </div>
            </div>
            <p className="mt-3 text-xs font-bold text-[var(--dim)]">
              🎬 開闢ムービーがカットインします（タップでスキップ可）
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmPrestige(false)}
                className="flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] py-3 font-black"
              >
                まだ捏ねる
              </button>
              <button
                type="button"
                onClick={startPrestige}
                className="flex-1 rounded-full bg-[var(--accent)] py-3 font-black text-[var(--on-accent)] shadow-lg"
              >
                🌅 開闢する！
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 開闢ムービー cut-in */}
      {movie && <KaibyakuMovie {...movie} onSkip={finishKaibyakuMovie} />}

      {/* Reset confirm modal */}
      {confirmReset && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 px-4" role="dialog" aria-modal="true" aria-label="リセットの確認">
          <div className="toast-in w-full max-w-sm rounded-3xl bg-[var(--surface)] px-6 py-6 text-center shadow-xl">
            <p className="text-5xl" aria-hidden="true">🗑️</p>
            <h2 className="mt-2 text-xl font-black">本当にリセットしますか？</h2>
            <p className="mt-2 font-bold text-[var(--dim)] tabular-nums">
              累計{fmt(game.totalBowls)}杯・{fmtYen(game.totalEarned)}の記録が消えます。元には戻せません。
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 rounded-full border border-[var(--border)] py-3 font-black"
              >
                やめておく
              </button>
              <button
                type="button"
                disabled={resetMutation.isPending}
                onClick={() => {
                  resettingRef.current = true;
                  resetMutation.mutate();
                }}
                className="flex-1 rounded-full bg-[var(--pink)] py-3 font-black text-white disabled:opacity-50"
              >
                {resetMutation.isPending ? "リセット中…" : "リセットする"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShopRow(props: {
  emoji: string;
  name: string;
  desc: string;
  badge?: string;
  epic?: boolean;
  cost: number;
  affordable: boolean;
  onBuy: () => void;
  buyLabel: string;
}) {
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl px-3 py-3 ${
        props.epic
          ? "border-2 border-[#ffb703] shadow-[0_0_18px_rgba(255,183,3,0.45)]"
          : "border border-[var(--border)] bg-[var(--surface)]"
      }`}
      style={
        props.epic
          ? {
              backgroundImage:
                "linear-gradient(100deg, rgba(255,89,100,0.16), rgba(255,183,3,0.18) 30%, rgba(110,232,110,0.14) 55%, rgba(76,201,240,0.18) 80%, rgba(255,122,200,0.16)), linear-gradient(var(--surface), var(--surface))",
            }
          : undefined
      }
    >
      <span className={props.epic ? "text-4xl" : "text-3xl"} aria-hidden="true">{props.emoji}</span>
      <div className="min-w-0 flex-1">
        <p className={`font-black ${props.epic ? "rainbow-text text-lg" : ""}`}>
          {props.name}
          {props.badge && (
            <span className="ml-2 rounded-full bg-[var(--surface-alt)] px-2 py-0.5 text-xs font-black tabular-nums text-[var(--accent)]">
              {props.badge}
            </span>
          )}
        </p>
        <p className="text-xs font-bold text-[var(--dim)]">{props.desc}</p>
      </div>
      <button
        type="button"
        onClick={props.onBuy}
        disabled={!props.affordable}
        aria-label={props.buyLabel}
        className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-2 text-sm font-black tabular-nums text-[var(--on-accent)] transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
      >
        {fmtYen(props.cost)}
      </button>
    </div>
  );
}

/** Deterministic star field for the 星 / 宇宙 backdrops. */
const COSMOS_STARS = Array.from({ length: 72 }, (_, i) => ({
  x: (i * 41.3 + 3) % 98 + 1,
  y: (i * 29.7 + 2) % 72 + 2,
  size: 2 + ((i * 7) % 4),
  color: ["#ffffff", "#ffd34d", "#aee9ff", "#ffc2dd"][i % 4] ?? "#ffffff",
  delay: (i % 14) * 0.19,
}));

/**
 * Stage backdrop that grows with the endgame equipment:
 * 1 = うどん大陸 (landmass + noodle rivers), 2 = うどんの星 (ringed dough
 * planet), 3 = うどん宇宙 (deep space + galaxy swirl), then the mythic
 * tiers: 4 = 高天原 (sea of clouds + shrine), 5 = 八百万 (a host of
 * kneading gods), 6 = 国産み (noodle strand dripping islands into the
 * sea), 7 = 混沌饂飩 (formless dough vortex), 8 = 饂飩創世神 (radiant dawn).
 */
function ScaleBackdrop({ level }: { level: number }) {
  if (level === 1) {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(110,190,240,0.38), rgba(170,225,190,0.18) 55%, transparent 82%)",
          }}
        />
        <div className="absolute right-[9%] top-[7%] h-14 w-14 rounded-full bg-[#ffd34d] opacity-80 shadow-[0_0_36px_rgba(255,211,77,0.9)]" />
        <svg viewBox="0 0 600 430" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <path d="M0 330 Q110 262 230 318 T470 306 T600 330 V430 H0 Z" fill="#5a9e4b" opacity="0.42" />
          <path d="M0 372 Q140 316 300 362 T600 356 V430 H0 Z" fill="#e0cda6" opacity="0.55" />
          {/* noodle rivers winding across the continent */}
          <path d="M40 430 Q120 372 96 330 Q76 296 150 282" fill="none" stroke="#fff3d6" strokeWidth="11" strokeLinecap="round" opacity="0.85" />
          <path d="M560 430 Q500 380 536 336 Q562 304 500 288" fill="none" stroke="#fff3d6" strokeWidth="11" strokeLinecap="round" opacity="0.85" />
          <path d="M300 430 Q330 392 306 362" fill="none" stroke="#e8c98a" strokeWidth="9" strokeLinecap="round" opacity="0.8" />
        </svg>
        <span className="absolute bottom-[16%] left-[4%] text-3xl opacity-90">🏔️</span>
        <span className="absolute bottom-[24%] left-[11%] text-2xl opacity-90">🌲</span>
        <span className="absolute bottom-[13%] right-[26%] text-2xl opacity-90">🌲</span>
      </div>
    );
  }
  if (level === 2) {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 40%, rgba(90,70,200,0.30), rgba(30,20,90,0.42) 62%, rgba(16,10,60,0.30) 100%)",
          }}
        />
        {COSMOS_STARS.slice(0, 44).map((s, i) => (
          <span
            key={i}
            className="twinkle absolute rounded-full"
            style={{
              left: `${s.x}%`,
              top: `${s.y}%`,
              width: s.size,
              height: s.size,
              backgroundColor: s.color,
              boxShadow: `0 0 7px ${s.color}`,
              animationDelay: `${s.delay}s`,
            }}
          />
        ))}
        {/* The dough planet itself, ringed, looming behind the dough */}
        <div className="absolute left-1/2 top-[44%] aspect-square w-[min(80vw,390px)] -translate-x-1/2 -translate-y-1/2">
          <div
            className="absolute inset-0 rounded-full opacity-60"
            style={{
              background:
                "radial-gradient(circle at 34% 30%, #fff3d6, #f6c6cf 38%, #e85d75 68%, #8a3b5e 100%)",
              boxShadow: "inset -34px -22px 60px rgba(60,10,60,0.55), 0 0 54px rgba(232,93,117,0.55)",
            }}
          />
          <div
            className="absolute left-1/2 top-1/2 h-[30%] w-[138%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-[11px] border-[#ffd34d]/55"
            style={{ transform: "translate(-50%, -50%) rotate(-17deg)", boxShadow: "0 0 22px rgba(255,211,77,0.5)" }}
          />
        </div>
        <div className="absolute left-[7%] top-[12%] h-11 w-11 rounded-full bg-[#f3e7d3] opacity-90 shadow-[inset_-10px_-6px_16px_rgba(90,70,40,0.45),0_0_20px_rgba(255,243,214,0.7)]" />
        <span className="scale-drift absolute right-[6%] top-[20%] text-4xl" style={{ animationDelay: "1.1s" }}>🛰️</span>
      </div>
    );
  }
  if (level === 3) {
    return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(8,4,38,0.94), rgba(32,10,78,0.82) 46%, rgba(74,18,104,0.42) 76%, transparent 100%)",
        }}
      />
      {COSMOS_STARS.map((s, i) => (
        <span
          key={i}
          className="twinkle absolute rounded-full"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
            backgroundColor: s.color,
            boxShadow: `0 0 8px ${s.color}, 0 0 16px ${s.color}`,
            animationDelay: `${s.delay}s`,
          }}
        />
      ))}
      {/* Galaxy of noodles swirling behind the dough */}
      <div className="galaxy-swirl absolute left-1/2 top-[42%] aspect-square w-[min(105vw,540px)] rounded-full" />
      <div className="shooting-star absolute left-[16%] top-[13%]" />
      <span className="scale-drift absolute left-[5%] top-[19%] text-5xl drop-shadow-[0_0_16px_rgba(255,194,221,0.9)]">🪐</span>
      <span className="scale-drift absolute right-[7%] top-[27%] text-3xl drop-shadow-[0_0_14px_rgba(174,233,255,0.9)]" style={{ animationDelay: "0.8s" }}>🌍</span>
      <span className="scale-drift absolute bottom-[30%] left-[6%] text-2xl drop-shadow-[0_0_12px_rgba(255,211,77,0.9)]" style={{ animationDelay: "1.6s" }}>☄️</span>
    </div>
    );
  }
  if (level === 4) {
    // 高天原: dawn sky over a sea of clouds, shrine gate on the horizon.
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(255,183,120,0.55), rgba(255,194,221,0.38) 42%, rgba(255,243,214,0.30) 68%, transparent 92%)",
          }}
        />
        <div className="absolute left-1/2 top-[16%] h-24 w-24 -translate-x-1/2 rounded-full bg-[#fff3d6] opacity-90 shadow-[0_0_60px_rgba(255,211,77,0.95)]" />
        <span className="absolute bottom-[30%] left-1/2 -translate-x-1/2 text-7xl opacity-80 drop-shadow-[0_0_18px_rgba(255,183,3,0.8)]">⛩️</span>
        <svg viewBox="0 0 600 430" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <path d="M0 356 Q80 318 170 348 T360 342 T600 352 V430 H0 Z" fill="#ffffff" opacity="0.55" />
          <path d="M0 392 Q110 356 230 386 T470 380 T600 390 V430 H0 Z" fill="#fff7e8" opacity="0.75" />
        </svg>
        <span className="scale-drift absolute left-[6%] top-[24%] text-3xl opacity-90">☁️</span>
        <span className="scale-drift absolute right-[8%] top-[32%] text-4xl opacity-90" style={{ animationDelay: "1.2s" }}>☁️</span>
        <span className="scale-drift absolute left-[14%] top-[44%] text-2xl opacity-80" style={{ animationDelay: "0.6s" }}>🕊️</span>
      </div>
    );
  }
  if (level === 5) {
    // 八百万: a golden host of gods, hands and sparkles filling the sky.
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 38%, rgba(255,211,77,0.42), rgba(255,122,200,0.26) 48%, rgba(120,60,180,0.30) 82%, transparent 100%)",
          }}
        />
        {COSMOS_STARS.map((st, i) => (
          <span
            key={i}
            className="twinkle absolute"
            style={{
              left: `${st.x}%`,
              top: `${st.y}%`,
              fontSize: 10 + (i % 4) * 5,
              color: st.color,
              animationDelay: `${st.delay}s`,
            }}
          >
            {i % 5 === 0 ? "🙏" : "✦"}
          </span>
        ))}
        <span className="scale-drift absolute left-[5%] top-[18%] text-4xl drop-shadow-[0_0_16px_rgba(255,211,77,0.9)]">🙌</span>
        <span className="scale-drift absolute right-[6%] top-[24%] text-4xl drop-shadow-[0_0_16px_rgba(255,194,221,0.9)]" style={{ animationDelay: "0.9s" }}>🙌</span>
        <span className="scale-drift absolute bottom-[28%] left-[10%] text-3xl" style={{ animationDelay: "1.5s" }}>⛩️</span>
        <span className="scale-drift absolute bottom-[30%] right-[11%] text-3xl" style={{ animationDelay: "0.4s" }}>🏮</span>
      </div>
    );
  }
  if (level === 6) {
    // 国産み: a noodle strand drips from heaven, islands born in the sea.
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(140,210,255,0.42), rgba(190,235,255,0.22) 46%, rgba(40,130,200,0.38) 78%, rgba(20,90,160,0.45) 100%)",
          }}
        />
        <svg viewBox="0 0 600 430" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {/* the dripping noodle strand */}
          <path d="M300 -10 Q286 90 302 170 Q314 232 300 300" fill="none" stroke="#bd843f" strokeWidth="17" strokeLinecap="round" opacity="0.9" />
          <path d="M300 -10 Q286 90 302 170 Q314 232 300 300" fill="none" stroke="#fff6df" strokeWidth="12" strokeLinecap="round" />
          <circle cx="300" cy="316" r="13" fill="#fff6df" stroke="#bd843f" strokeWidth="3" />
          {/* newborn islands */}
          <path d="M196 372 Q300 322 404 372 Q360 396 300 396 Q240 396 196 372 Z" fill="#5a9e4b" opacity="0.85" />
          <path d="M36 398 Q110 366 184 398 Q140 416 108 416 Q70 416 36 398 Z" fill="#6cb85c" opacity="0.8" />
          <path d="M420 400 Q496 368 566 400 Q524 418 492 418 Q452 418 420 400 Z" fill="#6cb85c" opacity="0.8" />
          {/* waves */}
          <path d="M0 404 Q60 390 120 404 T240 404 T360 404 T480 404 T600 404" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
          <path d="M0 424 Q60 410 120 424 T240 424 T360 424 T480 424 T600 424" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.4" />
        </svg>
        <span className="absolute bottom-[19%] left-[44%] text-3xl">🌲</span>
        <span className="scale-drift absolute left-[8%] top-[16%] text-3xl opacity-90">☁️</span>
        <span className="scale-drift absolute right-[9%] top-[22%] text-2xl opacity-90" style={{ animationDelay: "1.1s" }}>🕊️</span>
      </div>
    );
  }
  if (level === 7) {
    // 混沌饂飩: formless dough swirling in pre-creation darkness.
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 44%, rgba(90,40,140,0.55), rgba(24,8,52,0.88) 58%, rgba(6,2,20,0.95) 100%)",
          }}
        />
        <div className="galaxy-swirl absolute left-1/2 top-[44%] aspect-square w-[min(115vw,580px)] rounded-full" />
        <div className="rainbow-halo absolute left-1/2 top-[44%] aspect-square w-[min(92vw,470px)] rounded-full opacity-70" />
        {COSMOS_STARS.slice(0, 36).map((st, i) => (
          <span
            key={i}
            className="twinkle absolute rounded-full"
            style={{
              left: `${st.x}%`,
              top: `${st.y}%`,
              width: st.size,
              height: st.size,
              backgroundColor: st.color,
              boxShadow: `0 0 9px ${st.color}`,
              animationDelay: `${st.delay}s`,
            }}
          />
        ))}
        <span className="scale-drift absolute left-[6%] top-[20%] text-4xl drop-shadow-[0_0_18px_rgba(179,136,255,0.95)]">🌪️</span>
        <span className="scale-drift absolute bottom-[28%] right-[7%] text-3xl drop-shadow-[0_0_16px_rgba(255,122,200,0.9)]" style={{ animationDelay: "1.3s" }}>🌀</span>
      </div>
    );
  }
  // 饂飩創世神: radiant dawn, rays and halo over the remade world.
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 40%, rgba(255,246,214,0.85), rgba(255,211,120,0.5) 38%, rgba(255,160,200,0.34) 64%, rgba(150,110,255,0.28) 88%, transparent 100%)",
        }}
      />
      <div className="speed-lines absolute left-1/2 top-[42%] aspect-square w-[min(120vw,620px)] rounded-full opacity-80" />
      <div className="rainbow-halo absolute left-1/2 top-[42%] aspect-square w-[min(88vw,450px)] rounded-full" />
      <div className="absolute left-1/2 top-[13%] h-28 w-28 -translate-x-1/2 rounded-full bg-[#fffbe8] opacity-95 shadow-[0_0_80px_rgba(255,211,77,1)]" />
      {COSMOS_STARS.map((st, i) => (
        <span
          key={i}
          className="twinkle absolute"
          style={{
            left: `${st.x}%`,
            top: `${st.y}%`,
            fontSize: 11 + (i % 4) * 5,
            color: st.color,
            animationDelay: `${st.delay}s`,
          }}
        >
          ✦
        </span>
      ))}
      <span className="scale-drift absolute left-[5%] top-[26%] text-4xl drop-shadow-[0_0_18px_rgba(255,211,77,0.95)]">⛩️</span>
      <span className="scale-drift absolute right-[6%] top-[30%] text-4xl drop-shadow-[0_0_18px_rgba(255,194,221,0.95)]" style={{ animationDelay: "0.8s" }}>🙏</span>
      <span className="scale-drift absolute bottom-[27%] left-[9%] text-3xl" style={{ animationDelay: "1.4s" }}>🏝️</span>
      <span className="scale-drift absolute bottom-[29%] right-[10%] text-3xl" style={{ animationDelay: "0.5s" }}>🌅</span>
    </div>
  );
}

/**
 * The serving bowl. Noodles are thick strands stroked in three passes
 * (warm shadow edge / creamy noodle / highlight) so they read as udon
 * at small size against the broth, with a menu-specific topping.
 */
function BowlSvg({ menu }: { menu: MenuItem }) {
  const moundPaths = [
    "M32 70 Q50 58 68 70 Q86 80 104 70 Q122 60 148 70",
    "M46 80 Q62 70 78 80 Q94 88 110 80 Q124 73 138 79",
    "M66 63 Q82 55 98 63",
  ];
  const liftedPaths = [
    "M96 58 q-5 14 1 26",
    "M104 60 q0 14 6 24",
    "M112 58 q5 12 1 24",
  ];
  const strandPasses = [
    { w: 10, color: "#bd843f", dy: 1.5 },
    { w: 7, color: "#fff6df", dy: 0 },
    { w: 2.4, color: "rgba(255,255,255,0.85)", dy: -2 },
  ];
  const rainbowNoodles = menu.id === "niji";
  const rainbowPalette = ["#ff5964", "#ffb703", "#ffe93d", "#6ee86e", "#4cc9f0", "#b388ff", "#ff7ac8"];
  const strands = (paths: string[], scale = 1) =>
    strandPasses.map((pass, passIdx) => (
      <g
        key={pass.color}
        transform={`translate(0 ${pass.dy})`}
        fill="none"
        strokeWidth={pass.w * scale}
        strokeLinecap="round"
      >
        {paths.map((d, i) => (
          <path
            key={d}
            d={d}
            stroke={
              rainbowNoodles && passIdx === 1
                ? (rainbowPalette[(i + (scale < 1 ? 3 : 0)) % rainbowPalette.length] ?? pass.color)
                : pass.color
            }
          />
        ))}
      </g>
    ));

  const topping = (() => {
    switch (menu.id) {
      case "bukkake":
        return (
          <g>
            <circle cx="132" cy="67" r="12" fill="#ffe93d" stroke="#d9a441" strokeWidth="2.5" />
            <circle cx="132" cy="67" r="8" fill="#fff7ae" />
            <path d="M132 59 V75 M124 67 H140 M126 61 L138 73 M138 61 L126 73" stroke="#e8c95a" strokeWidth="2" />
          </g>
        );
      case "kamatama":
        return (
          <g>
            <ellipse cx="130" cy="73" rx="19" ry="8" fill="#ffffff" opacity="0.92" />
            <circle cx="130" cy="68" r="12" fill="#f59e0b" stroke="#d97706" strokeWidth="2.5" />
            <circle cx="125" cy="63" r="3.5" fill="#ffffff" opacity="0.85" />
          </g>
        );
      case "curry":
        return (
          <g>
            <rect x="114" y="57" width="17" height="13" rx="4" transform="rotate(-14 122 63)" fill="#7c3f16" />
            <rect x="131" y="67" width="16" height="12" rx="4" transform="rotate(18 139 73)" fill="#96501f" />
            <circle cx="125" cy="77" r="5.5" fill="#e07b39" />
          </g>
        );
      case "niku":
        return (
          <g>
            <ellipse cx="128" cy="66" rx="19" ry="9" transform="rotate(-12 128 66)" fill="#8a4b2a" />
            <ellipse cx="138" cy="78" rx="16" ry="8" transform="rotate(10 138 78)" fill="#a05a33" />
            <path d="M114 62 Q128 57 142 63 M126 75 Q138 71 150 77" fill="none" stroke="#f3e7d3" strokeWidth="3" strokeLinecap="round" />
          </g>
        );
      case "mentai":
        return (
          <g>
            <ellipse cx="130" cy="69" rx="19" ry="10" fill="#f6a8bb" stroke="#e85d75" strokeWidth="2.5" />
            {[[120, 66], [131, 63], [140, 70], [126, 73]].map(([x = 0, y = 0]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" fill="#e85d75" />
            ))}
          </g>
        );
      case "tempura":
        return (
          <g>
            <polygon points="70,34 92,22 88,44 74,48" fill="#d95f2b" stroke="#b95f24" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M50 84 Q36 56 52 38 Q64 26 76 38" fill="none" stroke="#b95f24" strokeWidth="17" strokeLinecap="round" />
            <path d="M50 84 Q36 56 52 38 Q64 26 76 38" fill="none" stroke="#e8934a" strokeWidth="13.5" strokeLinecap="round" />
            <path d="M48 82 Q35 56 50 40" fill="none" stroke="#ffc08a" strokeWidth="5" strokeLinecap="round" />
            <circle cx="42" cy="58" r="6" fill="#f2b06e" />
            <circle cx="51" cy="42" r="5.5" fill="#f2b06e" />
            <circle cx="63" cy="34" r="5" fill="#f2b06e" />
          </g>
        );
      case "sudachi":
        // すだち輪切りで丼を埋める
        return (
          <g>
            {[[52, 66], [84, 76], [118, 64], [140, 78]].map(([x = 0, y = 0]) => (
              <g key={`${x}-${y}`}>
                <circle cx={x} cy={y} r="11" fill="#5a9e4b" stroke="#3f7a33" strokeWidth="2" />
                <circle cx={x} cy={y} r="8.5" fill="#eaf6c8" />
                <path d={`M${x} ${y - 8} V${y + 8} M${x - 8} ${y} H${x + 8} M${x - 6} ${y - 6} L${x + 6} ${y + 6} M${x + 6} ${y - 6} L${x - 6} ${y + 6}`} stroke="#b7d94e" strokeWidth="1.8" />
              </g>
            ))}
          </g>
        );
      case "kitsune":
        // 大きなお揚げ一枚
        return (
          <g>
            <rect x="34" y="50" width="72" height="34" rx="10" transform="rotate(-6 70 67)" fill="#c97b2e" stroke="#9c5a1c" strokeWidth="2.5" />
            <path d="M44 60 Q70 54 96 60 M46 72 Q70 66 94 72" fill="none" stroke="#e8a54e" strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="58" cy="65" r="2.4" fill="#9c5a1c" opacity="0.7" />
            <circle cx="80" cy="60" r="2" fill="#9c5a1c" opacity="0.7" />
            <circle cx="72" cy="76" r="2.2" fill="#9c5a1c" opacity="0.7" />
          </g>
        );
      case "nikusuji":
        // 牛すじ＋こんにゃく
        return (
          <g>
            <ellipse cx="118" cy="64" rx="17" ry="9" transform="rotate(-14 118 64)" fill="#d9b48a" stroke="#a97c4f" strokeWidth="2" />
            <ellipse cx="136" cy="78" rx="14" ry="8" transform="rotate(12 136 78)" fill="#c9a173" stroke="#a97c4f" strokeWidth="2" />
            <rect x="42" y="60" width="18" height="14" rx="4" transform="rotate(-10 51 67)" fill="#8d8578" />
            <rect x="62" y="72" width="16" height="13" rx="4" transform="rotate(14 70 78)" fill="#7a7264" />
            {[[48, 65], [55, 70], [68, 76], [73, 81]].map(([x = 0, y = 0]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="#4c463c" />
            ))}
          </g>
        );
      case "tantan":
        // 肉味噌＋ラー油＋青梗菜
        return (
          <g>
            <ellipse cx="122" cy="68" rx="20" ry="10" fill="#7c3f16" />
            {[[112, 64], [124, 61], [134, 68], [118, 72]].map(([x = 0, y = 0]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="3" fill="#96501f" />
            ))}
            {[[58, 62], [76, 80], [96, 60], [146, 80]].map(([x = 0, y = 0]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="4.5" fill="#e0342b" opacity="0.85" />
            ))}
            <path d="M40 78 Q34 60 48 54 Q56 66 50 80 Q44 84 40 78 Z" fill="#5a9e4b" stroke="#3f7a33" strokeWidth="2" />
          </g>
        );
      case "truffle":
        // 卵黄＋黒トリュフの削り節
        return (
          <g>
            <ellipse cx="122" cy="76" rx="20" ry="8" fill="#ffffff" opacity="0.92" />
            <circle cx="122" cy="70" r="12" fill="#f59e0b" stroke="#d97706" strokeWidth="2.5" />
            <circle cx="117" cy="65" r="3.5" fill="#ffffff" opacity="0.85" />
            {[[52, 62, -18], [72, 74, 12], [92, 60, -8], [142, 62, 20], [62, 82, 6]].map(([x = 0, y = 0, r = 0]) => (
              <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="8" ry="4.5" transform={`rotate(${r} ${x} ${y})`} fill="#3a2e28" stroke="#241c17" strokeWidth="1.5" />
            ))}
          </g>
        );
      case "kinpaku":
        // 金箔一枚＋きらめき
        return (
          <g>
            <polygon points="58,52 104,46 116,68 84,80 54,72" fill="#ffd34d" stroke="#d9a441" strokeWidth="2" strokeLinejoin="round" opacity="0.96" />
            <polygon points="70,56 96,52 102,64 82,72 66,66" fill="#ffe93d" opacity="0.9" />
            {[[44, 54], [128, 56], [140, 76], [96, 86]].map(([x = 0, y = 0]) => (
              <path key={`${x}-${y}`} d={`M${x} ${y - 7} L${x + 2} ${y - 2} L${x + 7} ${y} L${x + 2} ${y + 2} L${x} ${y + 7} L${x - 2} ${y + 2} L${x - 7} ${y} L${x - 2} ${y - 2} Z`} fill="#ffb703" />
            ))}
          </g>
        );
      case "mentai_pink":
        // 明太子の山＋ピンクのきらめき（丼自体もピンクに光る）
        return (
          <g>
            <ellipse cx="124" cy="68" rx="22" ry="11" fill="#f6a8bb" stroke="#e85d75" strokeWidth="2.5" />
            {[[112, 65], [124, 61], [136, 67], [118, 72], [130, 73]].map(([x = 0, y = 0]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" fill="#e85d75" />
            ))}
            {[[46, 56], [66, 84], [150, 58]].map(([x = 0, y = 0]) => (
              <path key={`${x}-${y}`} d={`M${x} ${y - 8} L${x + 2.4} ${y - 2.4} L${x + 8} ${y} L${x + 2.4} ${y + 2.4} L${x} ${y + 8} L${x - 2.4} ${y + 2.4} L${x - 8} ${y} L${x - 2.4} ${y - 2.4} Z`} fill="#ff7ac8" />
            ))}
          </g>
        );
      case "niji":
        // 虹色の麺（strands側で着色）＋星屑
        return (
          <g>
            {[[40, 52, "#ff5964"], [140, 50, "#4cc9f0"], [152, 74, "#ffb703"], [30, 76, "#b388ff"]].map(([x, y, c]) => (
              <path key={`${x}-${y}`} d={`M${x} ${Number(y) - 8} L${Number(x) + 2.4} ${Number(y) - 2.4} L${Number(x) + 8} ${y} L${Number(x) + 2.4} ${Number(y) + 2.4} L${x} ${Number(y) + 8} L${Number(x) - 2.4} ${Number(y) + 2.4} L${Number(x) - 8} ${y} L${Number(x) - 2.4} ${Number(y) - 2.4} Z`} fill={String(c)} />
            ))}
          </g>
        );
      case "ginga":
        // 麺の渦巻き＋星屑
        return (
          <g>
            <path d="M90 72 m-34 0 a34 12 0 1 1 68 0 a26 9 0 1 1 -52 0 a17 6 0 1 1 34 0 a9 3.5 0 1 1 -18 0" fill="none" stroke="#aee9ff" strokeWidth="4" strokeLinecap="round" opacity="0.9" />
            {[[44, 60], [66, 82], [118, 58], [142, 74], [90, 64]].map(([x = 0, y = 0]) => (
              <path key={`${x}-${y}`} d={`M${x} ${y - 6} L${x + 1.8} ${y - 1.8} L${x + 6} ${y} L${x + 1.8} ${y + 1.8} L${x} ${y + 6} L${x - 1.8} ${y + 1.8} L${x - 6} ${y} L${x - 1.8} ${y - 1.8} Z`} fill="#ffffff" />
            ))}
          </g>
        );
      case "blackhole":
        // 漆黒の中心＋降着円盤
        return (
          <g>
            <ellipse cx="90" cy="72" rx="46" ry="14" fill="none" stroke="#ff9f43" strokeWidth="6" opacity="0.9" />
            <ellipse cx="90" cy="72" rx="36" ry="10.5" fill="none" stroke="#ffd34d" strokeWidth="4" opacity="0.95" />
            <ellipse cx="90" cy="72" rx="24" ry="9" fill="#000000" stroke="#ff7ac8" strokeWidth="2" />
            {[[40, 58], [146, 62], [128, 84]].map(([x = 0, y = 0]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" fill="#ffffff" />
            ))}
          </g>
        );
      case "kaibyaku_udon":
        // 開闢玉が浮かび、光が放射する
        return (
          <g>
            {[-50, -25, 0, 25, 50].map((deg) => (
              <line key={deg} x1="90" y1="34" x2={90 + Math.sin((deg * Math.PI) / 180) * 52} y2={34 - Math.cos((deg * Math.PI) / 180) * 30} stroke="#ffd34d" strokeWidth="3.5" strokeLinecap="round" opacity="0.75" />
            ))}
            <circle cx="90" cy="36" r="15" fill="#b388ff" stroke="#ff7ac8" strokeWidth="2.5" />
            <circle cx="84" cy="30" r="4.5" fill="#ffffff" opacity="0.9" />
            <path d="M78 42 Q90 34 102 42" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
            {[[44, 62], [140, 60], [122, 84]].map(([x = 0, y = 0]) => (
              <path key={`${x}-${y}`} d={`M${x} ${y - 7} L${x + 2} ${y - 2} L${x + 7} ${y} L${x + 2} ${y + 2} L${x} ${y + 7} L${x - 2} ${y + 2} L${x - 7} ${y} L${x - 2} ${y - 2} Z`} fill="#ffb703" />
            ))}
          </g>
        );
      default:
        // かけうどん: kamaboko slice.
        return (
          <g>
            <ellipse cx="44" cy="66" rx="13" ry="9" transform="rotate(-12 44 66)" fill="#ffffff" stroke="#e85d75" strokeWidth="2.5" />
            <path d="M38 66 q6 -7 12 0 q-6 5 -12 0" fill="none" stroke="#e85d75" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
    }
  })();

  const bowlBody =
    menu.id === "mentai_pink" ? "#e85d75"
    : menu.id === "ginga" ? "#2b2350"
    : menu.id === "blackhole" ? "#17122b"
    : menu.id === "kaibyaku_udon" ? "#8a5a1e"
    : menu.id === "kinpaku" ? "#8a6d1f"
    : "#33526b";
  const bowlBand =
    menu.id === "mentai_pink" ? "#f07d92"
    : menu.id === "ginga" ? "#443a7d"
    : menu.id === "blackhole" ? "#2b2350"
    : menu.id === "kaibyaku_udon" ? "#c98a2e"
    : menu.id === "kinpaku" ? "#b8912e"
    : menu.id === "niji" ? "#b388ff"
    : "#40688a";
  const bowlGlow =
    menu.id === "mentai_pink" ? "drop-shadow(0 0 14px rgba(255,122,200,0.95))"
    : menu.id === "kaibyaku_udon" ? "drop-shadow(0 0 14px rgba(255,183,3,0.9))"
    : menu.id === "blackhole" ? "drop-shadow(0 0 14px rgba(255,159,67,0.85))"
    : menu.id === "ginga" ? "drop-shadow(0 0 12px rgba(174,233,255,0.85))"
    : menu.id === "niji" ? "drop-shadow(0 0 12px rgba(179,136,255,0.8))"
    : undefined;
  const cosmic = menu.id === "ginga" || menu.id === "blackhole" || menu.id === "kaibyaku_udon";

  return (
    <svg
      viewBox="0 0 180 142"
      className="w-full drop-shadow-lg"
      style={bowlGlow ? { filter: bowlGlow } : undefined}
      aria-hidden="true"
    >
      {/* steam */}
      {[58, 90, 122].map((x, i) => (
        <path
          key={x}
          d={`M${x} 36 q-7 -10 0 -18 q7 -8 0 -16`}
          fill="none"
          stroke={menu.id === "mentai_pink" ? "#f6a8bb" : cosmic ? "#aee9ff" : "#8fb0bf"}
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.75"
          className="steam"
          style={{ animationDelay: `${i * 0.45}s`, transformBox: "fill-box", transformOrigin: "center" }}
        />
      ))}
      {/* back chopstick, behind the lifted noodles */}
      <line x1="146" y1="12" x2="108" y2="60" stroke="#6f421d" strokeWidth="6" strokeLinecap="round" />
      {/* bowl body */}
      <path d="M14 72 H166 Q160 120 118 130 H62 Q20 120 14 72 Z" fill={bowlBody} />
      <path d="M14 72 H166 Q164 84 160 92 H20 Q16 84 14 72 Z" fill={bowlBand} />
      <path d="M30 106 Q90 118 150 106" fill="none" stroke="#f7efe2" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
      {[62, 90, 118].map((x) => (
        <circle key={x} cx={x} cy={x === 90 ? 119 : 116} r="3" fill="#f7efe2" opacity="0.8" />
      ))}
      <rect x="64" y="130" width="52" height="8" rx="3" fill={bowlBody} />
      {/* rim and broth */}
      <ellipse cx="90" cy="72" rx="76" ry="19" fill="#f7efe2" stroke="#2a4359" strokeWidth="3" />
      <ellipse cx="90" cy="72" rx="68" ry="15" fill={menu.broth} />
      {/* thick noodle mound */}
      {strands(moundPaths)}
      {/* negi rings (earthly menus only) */}
      {!cosmic && menu.id !== "niji" && [[70, 84], [104, 86], [142, 78]].map(([x = 0, y = 0]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="5" fill="#5a9e4b" />
          <circle cx={x} cy={y} r="2.3" fill="#eaf6d8" />
        </g>
      ))}
      {topping}
      {/* noodles lifted by the chopsticks */}
      {strands(liftedPaths, 0.9)}
      {/* front chopstick pinching over the strands */}
      <line x1="126" y1="4" x2="96" y2="58" stroke="#7a4a21" strokeWidth="6" strokeLinecap="round" />
      <line x1="127.5" y1="6" x2="98" y2="56" stroke="rgba(255,220,170,0.7)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
