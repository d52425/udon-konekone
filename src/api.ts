// Save storage for the standalone build: the whole game state lives in
// one localStorage entry. The client is authoritative during play (it
// ticks locally); this layer just persists the snapshot so progress
// survives reloads and offline gains can be computed from `updatedAt`.
import type { GameState } from "./game";

const SAVE_KEY = "udon-konekone-save-v1";

interface SaveRecord {
  state: GameState;
  updatedAt: string;
}

function readRecord(): SaveRecord | null {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("state" in parsed) ||
      !("updatedAt" in parsed)
    ) {
      return null;
    }
    const record = parsed as { state: unknown; updatedAt: unknown };
    if (typeof record.state !== "object" || record.state === null) return null;
    if (typeof record.updatedAt !== "string") return null;
    // Spot-check the numeric core so a corrupt/hand-edited save falls
    // back to a fresh game instead of poisoning the simulation.
    const state = record.state as Record<string, unknown>;
    for (const key of ["money", "totalBowls", "totalEarned", "startedAt"]) {
      if (typeof state[key] !== "number" || !Number.isFinite(state[key])) {
        return null;
      }
    }
    return { state: record.state as GameState, updatedAt: record.updatedAt };
  } catch {
    return null;
  }
}

export const api = {
  async getSave(_args: Record<string, never>): Promise<{
    state: GameState | null;
    updatedAt: string | null;
  }> {
    const record = readRecord();
    if (!record) return { state: null, updatedAt: null };
    return { state: record.state, updatedAt: record.updatedAt };
  },

  async saveGame(args: { state: GameState }): Promise<{ updatedAt: string }> {
    const updatedAt = new Date().toISOString();
    const record: SaveRecord = { state: args.state, updatedAt };
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(record));
    return { updatedAt };
  },

  async resetGame(_args: Record<string, never>): Promise<{ ok: boolean }> {
    window.localStorage.removeItem(SAVE_KEY);
    return { ok: true };
  },
};
