import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { GAME_KEYS, GAME_META } from "@/lib/games";
import { getGameSettings, getWalletCoins, publicSession, type GameSessionRow } from "@/lib/game-server";
import { trackApiRequest } from "@/lib/usage-tracker";

/** Game hub data: per-game toggles/limits, balance, today's usage, active sessions. */
export async function GET(req: NextRequest) {
  trackApiRequest("api");
  const auth = await requireAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });

  try {
    const supabase = createAdminClient();
    await supabase.rpc("game_expire_sessions", { p_user_id: auth.userId! });

    const todayIst = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const [settings, gameSettings, wallet, daily, active, recent] = await Promise.all([
      getSettings(supabase),
      getGameSettings(supabase),
      getWalletCoins(supabase, auth.userId!),
      supabase.from("game_daily_plays").select("game_key, plays, free_used")
        .eq("user_id", auth.userId!).eq("play_date", todayIst),
      supabase.from("game_sessions").select("*")
        .eq("user_id", auth.userId!).eq("status", "active"),
      supabase.from("game_sessions").select("*")
        .eq("user_id", auth.userId!).neq("status", "active")
        .order("created_at", { ascending: false }).limit(10),
    ]);

    const byKey = new Map(gameSettings.map((g) => [g.game_key, g]));
    const dailyByKey = new Map((daily.data ?? []).map((d) => [d.game_key, d]));

    return NextResponse.json({
      success: true,
      data: {
        maintenance: settings.games_maintenance_mode,
        maintenance_message: settings.games_maintenance_message,
        coin_balance: wallet.coin_balance,
        games: GAME_KEYS.map((key) => {
          const cfg = byKey.get(key);
          const used = dailyByKey.get(key);
          return {
            ...GAME_META[key],
            enabled: cfg?.enabled ?? false,
            maintenance: cfg?.maintenance ?? true,
            entry_tiers: cfg?.entry_tiers ?? [],
            daily_limit: cfg?.daily_limit ?? 0,
            free_plays: cfg?.free_plays ?? 0,
            max_payout: cfg?.max_payout ?? 0,
            plays_today: used?.plays ?? 0,
            free_used_today: used?.free_used ?? 0,
          };
        }),
        active_sessions: (active.data ?? []).map((s) => publicSession(s as GameSessionRow)),
        recent_sessions: (recent.data ?? []).map((s) => publicSession(s as GameSessionRow)),
      },
    });
  } catch (err) {
    console.error("[games]", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
