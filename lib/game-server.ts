import type { SupabaseClient } from "@supabase/supabase-js";
import { GAME_META, type GameKey } from "@/lib/games";

/** Row shape returned by the game RPCs (includes the secret `state`). */
export interface GameSessionRow {
  id: string;
  user_id: string;
  game_key: GameKey;
  entry_coins: number;
  charged_coins: number;
  free_play: boolean;
  status: "active" | "cashed_out" | "lost" | "expired";
  step: number;
  current_multiplier: number;
  payout_coins: number;
  state: Record<string, unknown>;
  revealed: Record<string, unknown>;
  started_at: string;
  expires_at: string;
  settled_at: string | null;
  duplicate?: boolean;
  stale_step?: boolean;
}

/**
 * Strip secrets before anything reaches the client. The bomb/traps/crash
 * point/egg rarities are only exposed once the session is settled (so the
 * UI can show what was hidden), never while it is active.
 */
export function publicSession(row: GameSessionRow) {
  const settled = row.status !== "active";
  return {
    id: row.id,
    game_key: row.game_key,
    entry_coins: row.entry_coins,
    charged_coins: row.charged_coins,
    free_play: row.free_play,
    status: row.status,
    step: row.step,
    current_multiplier: Number(row.current_multiplier),
    payout_coins: row.payout_coins,
    revealed: row.revealed ?? {},
    started_at: row.started_at,
    expires_at: row.expires_at,
    settled_at: row.settled_at,
    server_now: new Date().toISOString(),
    ...(settled ? { outcome: row.state ?? {} } : {}),
  };
}

export async function getGameSettings(supabase: SupabaseClient) {
  const { data } = await supabase
    .from("game_settings")
    .select("game_key, enabled, maintenance, entry_tiers, daily_limit, free_plays, max_payout, config");
  return data ?? [];
}

export async function getWalletCoins(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase
    .from("wallets")
    .select("coin_balance, won_coins_balance")
    .eq("user_id", userId)
    .maybeSingle();
  return {
    coin_balance: Number(data?.coin_balance ?? 0),
    won_coins_balance: Number(data?.won_coins_balance ?? 0),
  };
}

export function gameErrorResponse(message: string) {
  const known: Record<string, { status: number; error: string }> = {
    games_maintenance: { status: 503, error: "Games are under maintenance. Back soon!" },
    game_maintenance: { status: 503, error: "This game is under maintenance." },
    game_disabled: { status: 403, error: "This game is currently disabled." },
    invalid_entry: { status: 400, error: "Invalid entry amount." },
    insufficient_balance: { status: 400, error: "Not enough playable Coins." },
    daily_limit_reached: { status: 429, error: "Daily play limit reached for this game." },
    session_already_active: { status: 409, error: "You already have an active session in this game." },
    session_not_found: { status: 404, error: "Game session not found." },
    unknown_game: { status: 404, error: "Unknown game." },
  };
  for (const [key, value] of Object.entries(known)) {
    if (message.includes(key)) return value;
  }
  return { status: 500, error: "Game server error. Please try again." };
}

export { GAME_META };
