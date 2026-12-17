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
  prestigeUpgrades: Record<string, number>; // blessing id -> level (stackable)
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
    prestigeUpgrades: {},
  };
}

/** Saves from before blessings became stackable stored owned ids as a
 *  string array; each owned blessing carries over as level 1. */
export type LegacyGameState = Omit<GameState, "prestigeUpgrades"> & {
  prestigeUpgrades?: string[] | Record<string, number>;
};

function normalizeBlessings(
  raw: string[] | Record<string, number> | undefined,
): Record<string, number> {
  const levels: Record<string, number> = {};
  if (Array.isArray(raw)) {
    for (const id of raw) levels[id] = (levels[id] ?? 0) + 1;
    return levels;
  }
  if (raw && typeof raw === "object") {
    for (const [id, level] of Object.entries(raw)) {
      if (Number.isFinite(level) && level > 0) levels[id] = Math.floor(level);
    }
  }
  return levels;
}

/** Fill in prestige fields for saves from before 饂飩開闢 existed.
 *  A legacy save's whole lifetime earnings count as this run's, so a
 *  long-played shop can open the heavens right away. */
export function normalizeState(state: LegacyGameState): GameState {
  return {
    ...freshState(),
    ...state,
    prestigeCount: state.prestigeCount ?? 0,
    orbs: state.orbs ?? 0,
    totalOrbs: state.totalOrbs ?? 0,
    runEarned: state.runEarned ?? state.totalEarned ?? 0,
    prestigeUpgrades: normalizeBlessings(state.prestigeUpgrades),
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
  cost: number; // 開闢玉 for the first level
  /** Each further level costs this many times the previous one, so
   *  stacking the strongest blessings stays an orb sink. */
  costGrowth: number;
}

/** Blessings stack without a level cap: multiplier blessings compound
 *  (×3 per level = ×3^Lv), additive ones add per level. Level 1 is
 *  exactly the old one-time effect, so old saves carry over as-is. */
export const PRESTIGE_UPGRADES: PrestigeUpgrade[] = [
  { id: "genesis_hand", name: "開闢の手", emoji: "🖐️", desc: "重ねるごとにタップのこね量 ×3（累乗）。世界を捏ね直した手は違う。", cost: 3, costGrowth: 1.6 },
  { id: "memory_funds", name: "前世の蓄え", emoji: "💰", desc: "開闢直後から売上金 ¥100万を所持して始まる。重ねるごとに開始資金 ×5。", cost: 8, costGrowth: 1.4 },
  { id: "memory_machines", name: "設備の記憶", emoji: "⚙️", desc: "重ねるごとに自動設備のこね量 ×2（累乗）。前世の設計図が残っている。", cost: 20, costGrowth: 1.4 },
  { id: "memory_combo", name: "連打の記憶", emoji: "🔥", desc: "1重ねごとにコンボゲージの持続 +0.6秒（最大+3.0秒）、キラキラフィーバーの倍率 +1。", cost: 35, costGrowth: 1.3 },
  { id: "memory_price", name: "老舗の格", emoji: "🏮", desc: "重ねるごとに全メニューの単価 ×2（累乗）。開闢を経た店の格が違う。", cost: 60, costGrowth: 1.4 },
  { id: "memory_crit", name: "会心の極意", emoji: "✦", desc: "1重ねごとに会心率 +10%、会心の倍率 +5。", cost: 100, costGrowth: 1.3 },
  { id: "memory_offline", name: "夢の中でも捏ねる", emoji: "🌙", desc: "1重ねごとに留守中の効率 +50%、上限 +16時間。", cost: 180, costGrowth: 1.3 },
  { id: "genesis_all", name: "饂飩創世", emoji: "🌌", desc: "重ねるごとに全てのこね量 ×5（累乗）。麺が宇宙を形作る。", cost: 400, costGrowth: 1.9 },
];

export function blessingLevel(state: GameState, id: string): number {
  return state.prestigeUpgrades?.[id] ?? 0;
}

export function hasBlessing(state: GameState, id: string): boolean {
  return blessingLevel(state, id) > 0;
}

/** Total 開闢玉 cost of buying `qty` more levels at current `level`. */
export function blessingCost(u: PrestigeUpgrade, level: number, qty: number): number {
  let total = 0;
  for (let i = 0; i < qty; i++) {
    total += Math.ceil(u.cost * Math.pow(u.costGrowth, level + i));
    if (!Number.isFinite(total)) return Infinity;
  }
  return total;
}

/** Multiplier on tap kneading from prestige + blessings. */
export function tapMultiplier(state: GameState): number {
  return (
    prestigeMultiplier(state) *
    Math.pow(3, blessingLevel(state, "genesis_hand")) *
    Math.pow(5, blessingLevel(state, "genesis_all"))
  );
}

/** Multiplier on auto-equipment kneading from prestige + blessings. */
export function autoMultiplier(state: GameState): number {
  return (
    prestigeMultiplier(state) *
    Math.pow(2, blessingLevel(state, "memory_machines")) *
    Math.pow(5, blessingLevel(state, "genesis_all"))
  );
}

/** Multiplier on bowl prices from blessings. */
export function priceMultiplier(state: GameState): number {
  return Math.pow(2, blessingLevel(state, "memory_price"));
}

/** 前世の蓄え: money in hand right after 開闢 (¥100万, ×5 per extra level). */
export function startingFunds(state: GameState): number {
  const level = blessingLevel(state, "memory_funds");
  return level > 0 ? 1_000_000 * Math.pow(5, level - 1) : 0;
}

/** 連打の記憶: combo gauge extension, capped so the chain still needs taps. */
export function blessingComboWindowMs(state: GameState): number {
  return Math.min(600 * blessingLevel(state, "memory_combo"), 3000);
}

/** 夢の中でも捏ねる: offline efficiency (50% base, +50% per level). */
export function offlineRateOf(state: GameState): number {
  return 0.5 * (1 + blessingLevel(state, "memory_offline"));
}

/** 夢の中でも捏ねる: offline cap in seconds (8h base, +16h per level). */
export function offlineCapSecOf(state: GameState): number {
  return (8 + 16 * blessingLevel(state, "memory_offline")) * 3600;
}

/** Human-readable total effect of a blessing at `level` (level >= 1). */
export function blessingEffectText(u: PrestigeUpgrade, level: number): string {
  switch (u.id) {
    case "genesis_hand":
      return `タップのこね量 ×${fmt(Math.pow(3, level))}`;
    case "memory_funds":
      return `開闢直後の所持金 ${fmtYen(1_000_000 * Math.pow(5, level - 1))}`;
    case "memory_machines":
      return `自動設備のこね量 ×${fmt(Math.pow(2, level))}`;
    case "memory_combo":
      return `コンボ持続 +${(Math.min(0.6 * level, 3)).toFixed(1)}秒／フィーバー ×${3 + level}`;
    case "memory_price":
      return `全メニューの単価 ×${fmt(Math.pow(2, level))}`;
    case "memory_crit":
      return `会心率 +${10 * level}%／会心倍率 ×${10 + 5 * level}`;
    case "memory_offline":
      return `留守中効率 ${50 * (1 + level)}%／上限 ${8 + 16 * level}時間`;
    case "genesis_all":
      return `全てのこね量 ×${fmt(Math.pow(5, level))}`;
    default:
      return u.desc;
  }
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
 * like it is accelerating. 虹色うどん raises the cap to 375 (×16).
 */
export const COMBO_CAP = 225;
export const COMBO_CAP_RAINBOW = 375;

export function comboMultiplier(combo: number, cap: number = COMBO_CAP): number {
  return 1 + Math.min(Math.max(combo, 0), cap) * 0.04;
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
  // --- 神話の領域: 宇宙の先は神々の世界 ---
  { id: "takamagahara", name: "高天原うどん", emoji: "⛩️", desc: "雲海の上の神殿で、神々の食卓に供える一杯。", baseCost: 15_000_000_000_000_000, perSec: 5_000_000_000 },
  { id: "yaoyorozu", name: "八百万うどん", emoji: "🙏", desc: "八百万の神が一斉に捏ねる。手の数が桁違い。", baseCost: 500_000_000_000_000_000, perSec: 45_000_000_000 },
  { id: "kuniumi", name: "国産みうどん", emoji: "🏝️", desc: "天から麺を垂らして国土を産む。島々は麺の雫から。", baseCost: 15_000_000_000_000_000_000, perSec: 400_000_000_000 },
  { id: "konton", name: "混沌饂飩", emoji: "🌪️", desc: "開闢前の混沌そのもの。形なき生地が渦巻いている。", baseCost: 500_000_000_000_000_000_000, perSec: 3_600_000_000_000 },
  { id: "souseishin", name: "饂飩創世神", emoji: "🌞", desc: "最終到達点。世界はこの一杯から捏ね直される。", baseCost: 15_000_000_000_000_000_000_000, perSec: 32_000_000_000_000 },
];

/** Endgame equipment that transforms the stage, smallest to largest.
 *  Owning the highest one sets the backdrop / header badge scale. */
export const SCALE_AUTO_IDS = [
  "tairiku",
  "hoshi",
  "uchu",
  "takamagahara",
  "yaoyorozu",
  "kuniumi",
  "konton",
  "souseishin",
] as const;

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
  /** Special effect while this menu is being served (display text). */
  effect?: string;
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
  // --- 王道・ご当地系: ここから先は単価＋提供中だけ効く効果つき ---
  { id: "sudachi", name: "すだちぶっかけ", emoji: "🟢", desc: "輪切りのすだちで丼を埋め尽くす徳島の爽快感。", effect: "コンボゲージの持続 +0.4秒。爽やかで手が止まらない。", price: 3_800, unlockCost: 1_200_000_000, broth: "#d9a85c", topping: "#7fb539" },
  { id: "kitsune", name: "きつねうどん", emoji: "🦊", desc: "甘く炊いた大きなお揚げが一枚どーん。", effect: "自動設備のこね量 ×1.5。お揚げの甘さで弟子も捗る。", price: 5_000, unlockCost: 6_000_000_000, broth: "#e8c98a", topping: "#b96a2c" },
  { id: "nikusuji", name: "肉すじコン", emoji: "🍢", desc: "とろとろ牛すじとこんにゃくの神戸の味。", effect: "コンボボーナス・コンボ清算 ×2。旨みで清算が太い。", price: 6_800, unlockCost: 30_000_000_000, broth: "#caa06a", topping: "#6b4a2f" },
  { id: "tantan", name: "担々うどん", emoji: "🌶️", desc: "ラー油と肉味噌、痺れる辛さの一杯。", effect: "会心の倍率 +5。辛さで会心が重くなる。", price: 9_200, unlockCost: 120_000_000_000, broth: "#c94f30", topping: "#8a2f1d" },
  { id: "truffle", name: "トリュフ釜玉", emoji: "🍄", desc: "卵黄に黒トリュフを削りかける贅沢釜玉。", effect: "タップのこね量 ×2。香りで手に力が入る。", price: 13_000, unlockCost: 500_000_000_000, broth: "#f2dfae", topping: "#3a2e28" },
  { id: "kinpaku", name: "金箔うどん", emoji: "✨", desc: "金箔を一枚貼った、目にも眩しい一杯。", effect: "単価 ×1.5（表示価格に反映済み）。", price: 20_000, unlockCost: 2_000_000_000_000, broth: "#f0d492", topping: "#ffd34d" },
  // --- めんたい系 ---
  { id: "mentai_pink", name: "明太ピンクうどん", emoji: "💗", desc: "明太ピンクに染まった海の幸の象徴。丼までピンクに光る。", effect: "会心率 +8%。", price: 30_000, unlockCost: 9_000_000_000_000, broth: "#f9c9d8", topping: "#e85d75" },
  // --- 宇宙・神話系 ---
  { id: "niji", name: "虹色うどん", emoji: "🌈", desc: "七色に染まった麺が虹を描く。", effect: "コンボブースト上限 ×10 → ×16（375コンボまで伸びる）。", price: 45_000, unlockCost: 40_000_000_000_000, broth: "#e8dff5", topping: "#b388ff" },
  { id: "ginga", name: "銀河ぶっかけ", emoji: "🌀", desc: "麺が渦巻き、星屑が出汁に瞬く銀河の一杯。", effect: "キラキラフィーバーの時間 7秒 → 12秒。", price: 70_000, unlockCost: 180_000_000_000_000, broth: "#2b2350", topping: "#aee9ff" },
  { id: "blackhole", name: "ブラックホールうどん", emoji: "🕳️", desc: "客も金も吸い込む漆黒の渦。降着円盤が眩しい。", effect: "提供中に離席すると留守中効率 +50%・上限 +8時間。", price: 120_000, unlockCost: 850_000_000_000_000, broth: "#17122b", topping: "#ff9f43" },
  { id: "kaibyaku_udon", name: "開闢うどん", emoji: "🌅", desc: "世界を捏ね直した者だけが辿り着く最終メニュー。", effect: "単価が開闢回数で伸びる：×(1＋開闢回数)。", price: 200_000, unlockCost: 4_000_000_000_000_000, broth: "#fff0c9", topping: "#ffb703" },
];

export function currentMenu(state: GameState): MenuItem {
  const found = MENUS.find((m) => m.id === state.currentMenu);
  if (found) return found;
  const [first] = MENUS;
  if (!first) throw new Error("MENUS is empty");
  return first;
}

// ---------------------------------------------------------------------------
// Menu effects: each effect applies only while that menu is being served,
// so choosing a menu is a build decision, not just a price ladder.
// ---------------------------------------------------------------------------

/** Price multiplier a menu carries by itself (金箔 ×1.5、開闢うどんは
 *  開闢回数で伸びる), on top of the 老舗の格 blessing. */
export function menuSelfPriceMultiplier(menu: MenuItem, state: GameState): number {
  if (menu.id === "kinpaku") return 1.5;
  if (menu.id === "kaibyaku_udon") return 1 + (state.prestigeCount ?? 0);
  return 1;
}

/** Effective ¥ per bowl for a menu (defaults to the one being served). */
export function menuPriceOf(state: GameState, menu: MenuItem = currentMenu(state)): number {
  return menu.price * priceMultiplier(state) * menuSelfPriceMultiplier(menu, state);
}

/** Combo cap while serving: 虹色うどん stretches it to 375 (×16). */
export function comboCapOf(state: GameState): number {
  return currentMenu(state).id === "niji" ? COMBO_CAP_RAINBOW : COMBO_CAP;
}

/** すだちぶっかけ: combo gauge lasts longer. */
export function comboWindowBonusMsOf(state: GameState): number {
  return currentMenu(state).id === "sudachi" ? 400 : 0;
}

/** きつねうどん: auto equipment kneads harder. */
export function autoMenuMultiplier(state: GameState): number {
  return currentMenu(state).id === "kitsune" ? 1.5 : 1;
}

/** 肉すじコン: combo milestone / settlement payouts double. */
export function comboBonusMultiplier(state: GameState): number {
  return currentMenu(state).id === "nikusuji" ? 2 : 1;
}

/** 担々うどん: crits hit heavier. */
export function critMultiplierBonusOf(state: GameState): number {
  return currentMenu(state).id === "tantan" ? 5 : 0;
}

/** トリュフ釜玉: taps knead double. */
export function tapMenuMultiplier(state: GameState): number {
  return currentMenu(state).id === "truffle" ? 2 : 1;
}

/** 明太ピンクうどん: crit chance up. */
export function critChanceBonusOf(state: GameState): number {
  return currentMenu(state).id === "mentai_pink" ? 0.08 : 0;
}

/** 銀河ぶっかけ: fever lasts 5 seconds longer. */
export function feverBonusMsOf(state: GameState): number {
  return currentMenu(state).id === "ginga" ? 5000 : 0;
}

/** ブラックホールうどん: while serving it, absence still earns. */
export function offlineMenuBoostOf(state: GameState): { rateBonus: number; capBonusSec: number } {
  return currentMenu(state).id === "blackhole"
    ? { rateBonus: 0.5, capBonusSec: 8 * 3600 }
    : { rateBonus: 0, capBonusSec: 0 };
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
  { bowls: 10_000_000_000_000, name: "高天原に供える者" },
  { bowls: 100_000_000_000_000, name: "八百万を統べる麺匠" },
  { bowls: 1_000_000_000_000_000, name: "国産みの神" },
  { bowls: 10_000_000_000_000_000, name: "混沌を捏ねる者" },
  { bowls: 100_000_000_000_000_000, name: "饂飩創世神" },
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
  { id: "takamagahara1", emoji: "⛩️", name: "高天原到達", desc: "高天原うどんを手に入れる", check: (s) => (s.autoCounts["takamagahara"] ?? 0) >= 1 },
  { id: "yaoyorozu1", emoji: "🙏", name: "八百万の手", desc: "八百万うどんを手に入れる", check: (s) => (s.autoCounts["yaoyorozu"] ?? 0) >= 1 },
  { id: "kuniumi1", emoji: "🏝️", name: "国産み", desc: "国産みうどんを手に入れる", check: (s) => (s.autoCounts["kuniumi"] ?? 0) >= 1 },
  { id: "konton1", emoji: "🌪️", name: "混沌を捏ねる", desc: "混沌饂飩を手に入れる", check: (s) => (s.autoCounts["konton"] ?? 0) >= 1 },
  { id: "souseishin1", emoji: "🌞", name: "饂飩創世神", desc: "饂飩創世神に到達する（最終設備）", check: (s) => (s.autoCounts["souseishin"] ?? 0) >= 1 },
  { id: "kaibyaku1", emoji: "🌅", name: "饂飩開闢", desc: "初めて世界を捏ね直す（プレステージ）", check: (s) => (s.prestigeCount ?? 0) >= 1 },
  { id: "kaibyaku5", emoji: "🌌", name: "五度の開闢", desc: "饂飩開闢を5回行う", check: (s) => (s.prestigeCount ?? 0) >= 5 },
  { id: "orbs100", emoji: "🔮", name: "開闢玉100個", desc: "開闢玉を累計100個集める（全こね×6）", check: (s) => (s.totalOrbs ?? 0) >= 100 },
  { id: "orbs1000", emoji: "👑", name: "開闢玉1000個", desc: "開闢玉を累計1,000個集める（全こね×51）", check: (s) => (s.totalOrbs ?? 0) >= 1_000 },
  { id: "mentaiPink", emoji: "💗", name: "明太ピンク", desc: "明太ピンクうどんを解放する（会心率+8%）", check: (s) => s.unlockedMenus.includes("mentai_pink") },
  { id: "nijiMenu", emoji: "🌈", name: "虹を捏ねる", desc: "虹色うどんを解放する（コンボ上限×16）", check: (s) => s.unlockedMenus.includes("niji") },
  { id: "gingaMenu", emoji: "🌀", name: "銀河をぶっかける", desc: "銀河ぶっかけを解放する（フィーバー12秒）", check: (s) => s.unlockedMenus.includes("ginga") },
  { id: "blackholeMenu", emoji: "🕳️", name: "事象の地平線", desc: "ブラックホールうどんを解放する", check: (s) => s.unlockedMenus.includes("blackhole") },
  { id: "kaibyakuMenu", emoji: "🌅", name: "最終メニュー", desc: "開闢うどんを解放する", check: (s) => s.unlockedMenus.includes("kaibyaku_udon") },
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
