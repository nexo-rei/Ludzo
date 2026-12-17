import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateGameState, isGameKey } from "@/lib/games";
import { gameErrorResponse, getWalletCoins, publicSession, type GameSessionRow } from "@/lib/game-server";
import { trackApiRequest } from "@/lib/usage-tracker";

/**
 * Start a single-player session. The outcome secret is generated here with
 * crypto RNG and stored server-side; entry Coins are debited atomically by
 * the game_start_session RPC (playable Coins only).
 */
export async function POST(req: NextRequest) {
  trackApiRequest("api");
  const auth = await requireAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });

  try {
    const body = await req.json().catch(() => ({}));
    const game = body.game;
    const entry = Number(body.entry);
    const idempotencyKey =
      typeof body.idempotency_key === "string" && body.idempotency_key.length <= 80
        ? body.idempotency_key
        : null;

    if (!isGameKey(game) || !Number.isInteger(entry) || entry < 0) {
      return NextResponse.json({ success: false, error: "Invalid game or entry." }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: user } = await supabase.from("users").select("id, status")
      .eq("id", auth.userId!).maybeSingle();
    if (!user) return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    if (user.status === "suspended") {
      return NextResponse.json({ success: false, error: "Account suspended" }, { status: 403 });
    }

    const { data, error } = await supabase.rpc("game_start_session", {
      p_user_id: auth.userId!,
      p_game_key: game,
      p_entry: entry,
      p_state: generateGameState(game),
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      const mapped = gameErrorResponse(error.message);
      return NextResponse.json({ success: false, error: mapped.error }, { status: mapped.status });
    }

    const wallet = await getWalletCoins(supabase, auth.userId!);
    return NextResponse.json({
      success: true,
      data: { session: publicSession(data as GameSessionRow), coin_balance: wallet.coin_balance },
    });
  } catch (err) {
    console.error("[games/start]", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
