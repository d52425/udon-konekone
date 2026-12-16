// Game definitions and pure helpers for うどんクリッカー.

export const KNEAD_PER_BALL = 15;

export interface GameState {
  money: number;
  kneadProgress: number; // こねポイント toward the next ball (0..KNEAD_PER_BALL)
  totalBowls: number;
  totalClicks: number;
  totalKnead: number;
  totalEarned: number;
  autoCounts: Record<string, number>;
  clickLevel: number;
  unlockedMenus: string[];
  currentMenu: string;
  startedAt: number;
  bestCombo: number;
  // --- 饂飩開闢 (prestige) ---
  prestigeCount: number; // how many times the world has been remade
  orbs: number; // 開闢玉 on hand (spendable on permanent blessings)
  totalOrbs: number; // 開闢玉 ever earned (drives the permanent multiplier)
  runEarned: number; // yen earned this run (drives the next prestige gain)
  prestigeUpgrades: string[]; // permanent blessings bought with orbs
}

export function freshState(): GameState {
  return {
    money: 0,
    kneadProgress: 0,
    totalBowls: 0,
    totalClicks: 0,
    totalKnead: 0,
    totalEarned: 0,
    autoCounts: {},
    clickLevel: 0,
    unlockedMenus: ["kake"],
    currentMenu: "kake",
    startedAt: Date.now(),
    bestCombo: 0,
    prestigeCount: 0,
    orbs: 0,
    totalOrbs: 0,
    runEarned: 0,
    prestigeUpgrades: [],
  };
}

/** Fill in prestige fields for saves from before 饂飩開闢 existed.
 *  A legacy save's whole lifetime earnings count as this run's, so a
 *  long-played shop can open the heavens right away. */
export function normalizeState(state: Partial<GameState> & GameState): GameState {
  return {
    ...freshState(),
    ...state,
    prestigeCount: state.prestigeCount ?? 0,
    orbs: state.orbs ?? 0,
    totalOrbs: state.totalOrbs ?? 0,
    runEarned: state.runEarned ?? state.totalEarned ?? 0,
    prestigeUpgrades: state.prestigeUpgrades ?? [],
    bestCombo: state.bestCombo ?? 0,
  };
}

// ---------------------------------------------------------------------------
// 饂飩開闢 (prestige): unmake the udon universe and knead it anew.
// Reset money / equipment / menus / click level; gain 開闢玉 based on this
// run's earnings. Every orb ever earned permanently boosts ALL kneading,
// and orbs can be spent on blessings that survive every future 開闢.
// ---------------------------------------------------------------------------

/** Yen of run earnings needed for the first orb. Gain grows with sqrt,
 *  so each further orb asks for quadratically more universe. */
export const PRESTIGE_BASE_YEN = 100_000_000; // ¥1億

export function prestigeGain(runEarned: number): number {
  if (runEarned < PRESTIGE_BASE_YEN) return 0;
  return Math.floor(Math.sqrt(runEarned / PRESTIGE_BASE_YEN));
}

/** Run earnings needed to reach `orbs` orbs from this prestige. */
export function prestigeYenFor(orbs: number): number {
  return orbs * orbs * PRESTIGE_BASE_YEN;
}

/** Permanent knead multiplier from every orb ever earned: +5% each.
 *  Spending orbs never lowers it. */
export function prestigeMultiplier(state: GameState): number {
  return 1 + (state.totalOrbs ?? 0) * 0.05;
}

export interface PrestigeUpgrade {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  cost: number; // 開闢玉
}

export const PRESTIGE_UPGRADES: PrestigeUpgrade[] = [
  { id: "genesis_hand", name: "開闢の手", emoji: "🖐️", desc: "タップのこね量 ×3。世界を捏ね直した手は違う。", cost: 3 },
  { id: "memory_funds", name: "前世の蓄え", emoji: "💰", desc: "開闢直後から売上金 ¥100万を所持して始まる。", cost: 8 },
  { id: "memory_machines", name: "設備の記憶", emoji: "⚙️", desc: "自動設備のこね量 ×2。前世の設計図が残っている。", cost: 20 },
  { id: "memory_combo", name: "連打の記憶", emoji: "🔥", desc: "コンボゲージの持続 +0.6秒、キラキラフィーバー ×4 に強化。", cost: 35 },
  { id: "memory_price", name: "老舗の格", emoji: "🏮", desc: "全メニューの単価 ×2。開闢を経た店の格が違う。", cost: 60 },
  { id: "memory_crit", name: "会心の極意", emoji: "✦", desc: "会心率 +10%、会心の倍率 ×10 → ×15。", cost: 100 },
  { id: "memory_offline", name: "夢の中でも捏ねる", emoji: "🌙", desc: "留守中の効率 50% → 100%、上限 8時間 → 24時間。", cost: 180 },
  { id: "genesis_all", name: "饂飩創世", emoji: "🌌", desc: "全てのこね量 ×5。麺が宇宙を形作る。", cost: 400 },
];

export function hasBlessing(state: GameState, id: string): boolean {
  return (state.prestigeUpgrades ?? []).includes(id);
}

/** Multiplier on tap kneading from prestige + blessings. */
export function tapMultiplier(state: GameState): number {
  return (
    prestigeMultiplier(state) *
    (hasBlessing(state, "genesis_hand") ? 3 : 1) *
    (hasBlessing(state, "genesis_all") ? 5 : 1)
  );
}

/** Multiplier on auto-equipment kneading from prestige + blessings. */
export function autoMultiplier(state: GameState): number {
  return (
    prestigeMultiplier(state) *
    (hasBlessing(state, "memory_machines") ? 2 : 1) *
    (hasBlessing(state, "genesis_all") ? 5 : 1)
  );
}

/** Multiplier on bowl prices from blessings. */
export function priceMultiplier(state: GameState): number {
  return hasBlessing(state, "memory_price") ? 2 : 1;
}

export interface PrestigeTitle {
  count: number;
  name: string;
}

export const PRESTIGE_TITLES: PrestigeTitle[] = [
  { count: 1, name: "開闢者" },
  { count: 3, name: "世界を捏ね直す者" },
  { count: 5, name: "饂飩の創世神" },
  { count: 10, name: "多元宇宙の麺匠" },
  { count: 25, name: "饂飩そのものの起源" },
];

export function prestigeTitle(count: number): string | null {
  let name: string | null = null;
  for (const t of PRESTIGE_TITLES) {
    if (count >= t.count) name = t.name;
  }
  return name;
}

/**
 * Combo boost: every chained tap raises ALL kneading (tap + auto equipment).
 * ×1.40 at 10 combo, ×2 at 25, ×3 at 50, ×5 at 100, capped at ×10 (225).
 * The multiplier visibly ticks up +0.04 per tap so the chain always feels
 * like it is accelerating.
 */
export function comboMultiplier(combo: number): number {
  return 1 + Math.min(Math.max(combo, 0), 225) * 0.04;
}

/** Crit chance also climbs with the combo: 7% base → 19% at 100 → 27% cap. */
export function comboCritChance(combo: number): number {
  return Math.min(0.07 + Math.max(combo, 0) * 0.0012, 0.27);
}

export interface AutoUpgrade {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  baseCost: number;
  perSec: number; // こね/秒 each
}

export const AUTO_UPGRADES: AutoUpgrade[] = [
  { id: "ashibumi", name: "足踏み", emoji: "🦶", desc: "ビニール袋に入れて足で踏む。讃岐の基本。", baseCost: 300, perSec: 1 },
  { id: "deshi", name: "弟子", emoji: "🧑‍🍳", desc: "修行中の弟子が捏ねてくれる。", baseCost: 4_000, perSec: 6 },
  { id: "seimenki", name: "製麺機", emoji: "⚙️", desc: "電動ローラーで一気に圧延。", baseCost: 45_000, perSec: 35 },
  { id: "shokunin", name: "うどん職人", emoji: "👨‍🍳", desc: "熟練の手つきで次々と玉が仕上がる。", baseCost: 450_000, perSec: 220 },
  { id: "tenpo", name: "店舗拡大", emoji: "🏮", desc: "2号店・3号店と暖簾を増やす。", baseCost: 6_000_000, perSec: 1_500 },
  { id: "kojo", name: "うどん工場", emoji: "🏭", desc: "ライン生産で大量の生地を捏ねる。", baseCost: 80_000_000, perSec: 12_000 },
  { id: "chain", name: "全国チェーン", emoji: "🗾", desc: "日本中の店舗で一斉に捏ねる。", baseCost: 1_200_000_000, perSec: 100_000 },
  { id: "teikoku", name: "うどん帝国", emoji: "👑", desc: "世界がうどんを捏ねている。", baseCost: 20_000_000_000, perSec: 900_000 },
  { id: "tairiku", name: "うどん大陸", emoji: "🗺️", desc: "大陸まるごと生地。山脈は麺、川は出汁。", baseCost: 500_000_000_000, perSec: 7_000_000 },
  { id: "hoshi", name: "うどんの星", emoji: "🪐", desc: "惑星ひとつが巨大な生地玉。衛星も捏ねる。", baseCost: 15_000_000_000_000, perSec: 60_000_000 },
  { id: "uchu", name: "うどん宇宙", emoji: "🌌", desc: "銀河の渦は麺の渦。宇宙そのものが捏ねられている。", baseCost: 500_000_000_000_000, perSec: 550_000_000 },
];

const COST_GROWTH = 1.15;

/** Total cost of buying `qty` more of an auto upgrade at current count. */
export function autoCost(u: AutoUpgrade, owned: number, qty: number): number {
  let total = 0;
  for (let i = 0; i < qty; i++) {
    total += Math.ceil(u.baseCost * Math.pow(COST_GROWTH, owned + i));
  }
  return total;
}

export function clickPower(state: GameState): number {
  return 1 + state.clickLevel;
}

export function clickUpgradeCost(level: number): number {
  return Math.ceil(200 * Math.pow(1.5, level));
}

export function autoPerSec(state: GameState): number {
  return AUTO_UPGRADES.reduce(
    (sum, u) => sum + (state.autoCounts[u.id] ?? 0) * u.perSec,
    0,
  );
}

export interface MenuItem {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  price: number; // ¥ per bowl
  unlockCost: number; // 0 = available from the start
  broth: string; // bowl surface color
  topping: string; // topping accent color
}

export const MENUS: MenuItem[] = [
  { id: "kake", name: "かけうどん", emoji: "🍜", desc: "いりこ出汁の王道。まずはこれ。", price: 350, unlockCost: 0, broth: "#e8c98a", topping: "#5a9e4b" },
  { id: "bukkake", name: "ぶっかけうどん", emoji: "🍋", desc: "濃い出汁をぶっかけ、すだちを添えて。", price: 500, unlockCost: 5_000, broth: "#d9a85c", topping: "#b7d94e" },
  { id: "kamatama", name: "釜玉うどん", emoji: "🥚", desc: "茹でたてに卵を絡める背徳の一杯。", price: 650, unlockCost: 40_000, broth: "#f2dfae", topping: "#f59e0b" },
  { id: "curry", name: "カレーうどん", emoji: "🍛", desc: "とろみ出汁カレーが麺に絡む。", price: 900, unlockCost: 350_000, broth: "#b96a2c", topping: "#7c3f16" },
  { id: "niku", name: "肉うどん", emoji: "🥩", desc: "甘辛く炊いた牛肉がどっさり。", price: 1_200, unlockCost: 3_000_000, broth: "#caa06a", topping: "#8a4b2a" },
  { id: "mentai", name: "明太クリームうどん", emoji: "🩷", desc: "明太ピンクのクリームソース。海の幸！", price: 1_800, unlockCost: 25_000_000, broth: "#f6c6cf", topping: "#e85d75" },
  { id: "tempura", name: "特上天ぷらうどん", emoji: "🍤", desc: "海老天がそびえ立つ看板メニュー。", price: 2_800, unlockCost: 200_000_000, broth: "#e8c98a", topping: "#e07b39" },
];

export function currentMenu(state: GameState): MenuItem {
  const found = MENUS.find((m) => m.id === state.currentMenu);
  if (found) return found;
  const [first] = MENUS;
  if (!first) throw new Error("MENUS is empty");
  return first;
}

export interface Title {
  bowls: number;
  name: string;
}

export const TITLES: Title[] = [
  { bowls: 0, name: "素人" },
  { bowls: 10, name: "見習い" },
  { bowls: 50, name: "麺職人" },
  { bowls: 200, name: "店長" },
  { bowls: 1_000, name: "うどんマイスター" },
  { bowls: 5_000, name: "讃岐の伝説" },
  { bowls: 25_000, name: "うどん王" },
  { bowls: 100_000, name: "神の手" },
  { bowls: 1_000_000, name: "うどんそのもの" },
  { bowls: 10_000_000_000, name: "大陸の覇者" },
  { bowls: 100_000_000_000, name: "うどんの星の主" },
  { bowls: 1_000_000_000_000, name: "うどん宇宙の創造主" },
];

export function currentTitle(totalBowls: number): Title {
  let t: Title = { bowls: 0, name: "素人" };
  for (const title of TITLES) {
    if (totalBowls >= title.bowls) t = title;
  }
  return t;
}

export interface Achievement {
  id: string;
  emoji: string;
  name: string;
  desc: string;
  check: (s: GameState) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: "bowl1", emoji: "🍜", name: "初めての一杯", desc: "うどんを1杯提供する", check: (s) => s.totalBowls >= 1 },
  { id: "bowl100", emoji: "💯", name: "百杯到達", desc: "累計100杯提供する", check: (s) => s.totalBowls >= 100 },
  { id: "bowl1000", emoji: "🏮", name: "千杯の暖簾", desc: "累計1,000杯提供する", check: (s) => s.totalBowls >= 1_000 },
  { id: "bowl10000", emoji: "🌊", name: "一万杯の波", desc: "累計10,000杯提供する", check: (s) => s.totalBowls >= 10_000 },
  { id: "bowl100000", emoji: "👑", name: "十万杯の王", desc: "累計100,000杯提供する", check: (s) => s.totalBowls >= 100_000 },
  { id: "click1000", emoji: "💪", name: "千回捏ね", desc: "生地を1,000回クリックする", check: (s) => s.totalClicks >= 1_000 },
  { id: "earn1m", emoji: "💴", name: "売上100万円", desc: "累計売上が100万円を超える", check: (s) => s.totalEarned >= 1_000_000 },
  { id: "earn100m", emoji: "🏦", name: "売上1億円", desc: "累計売上が1億円を超える", check: (s) => s.totalEarned >= 100_000_000 },
  { id: "menuAll", emoji: "📋", name: "全メニュー制覇", desc: "全てのメニューを解放する", check: (s) => s.unlockedMenus.length >= MENUS.length },
  { id: "auto100", emoji: "🦶", name: "捏ね部隊", desc: "自動化設備を合計100個そろえる", check: (s) => Object.values(s.autoCounts).reduce((a, b) => a + b, 0) >= 100 },
  { id: "combo50", emoji: "🔥", name: "50コンボブースト", desc: "50コンボに到達する（こね×3.0）", check: (s) => (s.bestCombo ?? 0) >= 50 },
  { id: "combo100", emoji: "🌈", name: "100コンボ暴走", desc: "100コンボに到達する（こね×5.0）", check: (s) => (s.bestCombo ?? 0) >= 100 },
  { id: "combo200", emoji: "👑", name: "200コンボの神", desc: "200コンボに到達する（こね×9.0）", check: (s) => (s.bestCombo ?? 0) >= 200 },
  { id: "tairiku1", emoji: "🗺️", name: "うどん大陸誕生", desc: "うどん大陸を手に入れる", check: (s) => (s.autoCounts["tairiku"] ?? 0) >= 1 },
  { id: "hoshi1", emoji: "🪐", name: "うどんの星誕生", desc: "うどんの星を手に入れる", check: (s) => (s.autoCounts["hoshi"] ?? 0) >= 1 },
  { id: "uchu1", emoji: "🌌", name: "うどん宇宙誕生", desc: "うどん宇宙を手に入れる", check: (s) => (s.autoCounts["uchu"] ?? 0) >= 1 },
  { id: "kaibyaku1", emoji: "🌅", name: "饂飩開闢", desc: "初めて世界を捏ね直す（プレステージ）", check: (s) => (s.prestigeCount ?? 0) >= 1 },
  { id: "kaibyaku5", emoji: "🌌", name: "五度の開闢", desc: "饂飩開闢を5回行う", check: (s) => (s.prestigeCount ?? 0) >= 5 },
  { id: "orbs100", emoji: "🔮", name: "開闢玉100個", desc: "開闢玉を累計100個集める（全こね×6）", check: (s) => (s.totalOrbs ?? 0) >= 100 },
  { id: "orbs1000", emoji: "👑", name: "開闢玉1000個", desc: "開闢玉を累計1,000個集める（全こね×51）", check: (s) => (s.totalOrbs ?? 0) >= 1_000 },
];

/** Japanese compact number: 12,345 / 1.23万 / 4.56億 / 7.89兆 …
 *  Units step by 10^4 (万進): 万 10^4, 億 10^8, 兆 10^12, 京 10^16,
 *  垓 10^20, 穣 10^24, 溝 10^28, 澗 10^32, 正 10^36, 載 10^40, 極 10^44,
 *  恒河沙 10^48, 阿僧祇 10^52, 那由他 10^56, 不可思議 10^60,
 *  無量大数 10^64. Every step must be present and correctly placed, or
 *  the coefficient explodes (212827京 instead of 21.3垓). */
const FMT_UNITS: [number, string][] = [
  [1e64, "無量大数"],
  [1e60, "不可思議"],
  [1e56, "那由他"],
  [1e52, "阿僧祇"],
  [1e48, "恒河沙"],
  [1e44, "極"],
  [1e40, "載"],
  [1e36, "正"],
  [1e32, "澗"],
  [1e28, "溝"],
  [1e24, "穣"],
  [1e20, "垓"],
  [1e16, "京"],
  [1e12, "兆"],
  [1e8, "億"],
  [1e4, "万"],
];

export function fmt(n: number): string {
  if (!Number.isFinite(n)) return "∞";
  const abs = Math.abs(n);
  if (abs < 10_000) {
    return Math.floor(n).toLocaleString("ja-JP");
  }
  // Past 9999無量大数 there is no bigger traditional unit; switch to
  // exponent notation rather than letting the coefficient explode again.
  if (abs >= 1e68) {
    let exp = Math.floor(Math.log10(abs));
    let mantissa = n / 10 ** exp;
    if (Math.abs(mantissa) >= 9.995) {
      exp += 1;
      mantissa = n / 10 ** exp;
    }
    const text = mantissa.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
    return `${text}×10^${exp}`;
  }
  for (let i = 0; i < FMT_UNITS.length; i++) {
    const unit = FMT_UNITS[i];
    if (!unit || abs < unit[0]) continue;
    // Rounding can push the coefficient to 10000 (9999.6万 → 10000万);
    // promote to the next unit up instead, unless already at 無量大数.
    let [value, label] = unit;
    let scaled = n / value;
    if (Math.abs(scaled) >= 9999.5 && i > 0) {
      const higher = FMT_UNITS[i - 1];
      if (higher) {
        [value, label] = higher;
        scaled = n / value;
      }
    }
    const absScaled = Math.abs(scaled);
    const raw =
      absScaled >= 100 ? scaled.toFixed(0) : absScaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2);
    // Trim trailing zeros only in the fractional part (600万 must stay 600万).
    const text = raw.includes(".") ? raw.replace(/0+$/, "").replace(/\.$/, "") : raw;
    return `${text}${label}`;
  }
  return Math.floor(n).toLocaleString("ja-JP");
}

export function fmtYen(n: number): string {
  return `¥${fmt(n)}`;
}

/** Knead amount with decimals while small, so the combo boost ticking up
 *  (+1.04 → +1.08 → …) is visible on every tap. */
export function fmtPower(n: number): string {
  const abs = Math.abs(n);
  if (abs < 10) return n.toFixed(2);
  if (abs < 100) return n.toFixed(1).replace(/\.0$/, "");
  return fmt(n);
}
