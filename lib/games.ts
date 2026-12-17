import { randomInt } from "crypto";

/**
 * Single-player games — shared definitions + server-side outcome generation.
 *
 * HARD RULE: every game stakes and pays playable Coins only
 * (wallets.coin_balance). Nothing here may touch won_coins_balance.
 * Secrets generated here are stored in game_sessions.state and must never
 * be sent to the client before they are revealed by play.
 */

export const GAME_KEYS = [
  "loot_mines",
  "crash_rocket",
  "balloon",
  "anda_phodo",
  "tower_climb",
] as const;
export type GameKey = (typeof GAME_KEYS)[number];

export function isGameKey(v: unknown): v is GameKey {
  return typeof v === "string" && (GAME_KEYS as readonly string[]).includes(v);
}

export const MINES_MULTIPLIERS = [1.03, 1.18, 1.38, 1.65, 2.07, 2.76, 4.14, 8.28];
export const TOWER_MULTIPLIERS = [1.38, 2.07, 3.1, 4.66, 6.99, 10.48, 15.72, 23.58, 35.37, 53.05];
export const BALLOON_POP_PCT = 15;
export const BALLOON_MAX_PUMPS = 15;
export const CRASH_MAX_MULTIPLIER = 25;
export const CRASH_GROWTH_PER_SEC = 0.15; // multiplier = e^(0.15 * seconds)

export const ANDA_REWARDS: Record<string, number> = {
  common: 5,
  rare: 15,
  epic: 50,
  legendary: 200,
  mythic: 1000,
};

export interface GameMeta {
  key: GameKey;
  name: string;
  emoji: string;
  tagline: string;
  howTo: string;
  gradient: string;
}

export const GAME_META: Record<GameKey, GameMeta> = {
  loot_mines: {
    key: "loot_mines",
    name: "Loot Mines",
    emoji: "💣",
    tagline: "9 boxes, 1 bomb. Kitna loot sakte ho?",
    howTo: "Har safe box par multiplier badhega. Bomb aaya toh sab gaya — sahi time par Cash Out karo!",
    gradient: "from-amber-500/30 via-orange-600/20 to-rose-700/30",
  },
  crash_rocket: {
    key: "crash_rocket",
    name: "Crash Rocket",
    emoji: "🚀",
    tagline: "Rocket udega, multiplier badhega… crash se pehle niklo!",
    howTo: "Multiplier live badhta hai. Crash hone se pehle Cash Out dabao, warna entry gayi.",
    gradient: "from-sky-500/30 via-indigo-600/20 to-violet-700/30",
  },
  balloon: {
    key: "balloon",
    name: "Balloon Phulao",
    emoji: "🎈",
    tagline: "Har pump par coins badhenge… phatne se pehle ruko!",
    howTo: "Har pump = x1.10 multiplier, lekin balloon kabhi bhi phat sakta hai. Max 15 pumps.",
    gradient: "from-pink-500/30 via-rose-500/20 to-red-600/30",
  },
  anda_phodo: {
    key: "anda_phodo",
    name: "Anda Phodo",
    emoji: "🥚",
    tagline: "Roz 3 free ande — legendary pet chhupa ho sakta hai!",
    howTo: "Entry bilkul free. Ek anda chuno, andar common se mythic tak kuch bhi nikal sakta hai.",
    gradient: "from-emerald-500/30 via-teal-600/20 to-cyan-700/30",
  },
  tower_climb: {
    key: "tower_climb",
    name: "Tower Climb",
    emoji: "🏰",
    tagline: "10 floors, har floor 3 darwaze, 1 trap. Top = jackpot!",
    howTo: "Sahi darwaza chunte jao, har floor par reward badhega. Trap aaya toh sab gaya.",
    gradient: "from-violet-500/30 via-purple-600/20 to-fuchsia-700/30",
  },
};

/** Crypto RNG float in [0,1). */
export function secureRandom(): number {
  return randomInt(0, 1_000_000_000) / 1_000_000_000;
}

function pickAndaRarity(): string {
  const r = secureRandom() * 100;
  if (r < 55) return "common";
  if (r < 83) return "rare";
  if (r < 95) return "epic";
  if (r < 99) return "legendary";
  return "mythic";
}

/** Secret state decided at session start. Never return this to the client. */
export function generateGameState(game: GameKey): Record<string, unknown> {
  switch (game) {
    case "loot_mines":
      return { bomb: randomInt(0, 9) };
    case "tower_climb":
      return { traps: Array.from({ length: 10 }, () => randomInt(0, 3)) };
    case "balloon":
      // Pop point decided up front: geometric with 15% per pump, cap 15.
      return { pop_at: balloonPopPoint() };
    case "anda_phodo":
      return { eggs: [pickAndaRarity(), pickAndaRarity(), pickAndaRarity()] };
    case "crash_rocket":
      return { crash_point: crashPoint() };
  }
}

function balloonPopPoint(): number {
  // Returns the pump number on which it pops (1..15), or 16 = survives all.
  for (let pump = 1; pump <= BALLOON_MAX_PUMPS; pump++) {
    if (secureRandom() * 100 < BALLOON_POP_PCT) return pump;
  }
  return BALLOON_MAX_PUMPS + 1;
}

function crashPoint(): number {
  // ~5% instant crash; otherwise 0.95/(1-u): P(reach 2x) ≈ 47%, cap 25x.
  if (secureRandom() < 0.05) return 1;
  const u = secureRandom();
  return Math.min(CRASH_MAX_MULTIPLIER, Math.max(1, Math.floor((0.95 / (1 - u)) * 100) / 100));
}

export function crashMultiplierAt(startedAtMs: number, nowMs: number): number {
  const secs = Math.max(0, (nowMs - startedAtMs) / 1000);
  return Math.min(CRASH_MAX_MULTIPLIER, Math.exp(CRASH_GROWTH_PER_SEC * secs));
}

export function balloonMultiplier(pumps: number): number {
  return Math.round(Math.pow(1.1, pumps) * 100) / 100;
}
