import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { crashMultiplierAt } from "@/lib/games";
import { gameErrorResponse, getWalletCoins, publicSession, type GameSessionRow } from "@/lib/game-server";
import { trackApiRequest } from "@/lib/usage-tracker";

/**
 * Cash out exactly once. For Crash Rocket the multiplier is computed from
 * the SERVER clock and compared with the predetermined crash point — the
 * client animation is cosmetic only.
 */
export async function POST(req: NextRequest) {
  trackApiRequest("api");
  const auth = await requireAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });

  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = typeof body.session_id === "string" ? body.session_id : "";
    if (!sessionId) return NextResponse.json({ success: false, error: "Invalid session." }, { status: 400 });

    const supabase = createAdminClient();
    const { data: session } = await supabase.from("game_sessions").select("*")
      .eq("id", sessionId).eq("user_id", auth.userId!).maybeSingle();
    if (!session) return NextResponse.json({ success: false, error: "Game session not found." }, { status: 404 });
    const s = session as GameSessionRow;

    if (s.status === "active" && s.game_key === "anda_phodo") {
      return NextResponse.json({ success: false, error: "Pick an egg first." }, { status: 400 });
    }
    let mode: "cashout" | "lost" | "expired" = "cashout";
    let multiplier: number | null = null;

    if (s.status === "active" && new Date(s.expires_at).getTime() <= Date.now()) {
      mode = "expired";
    } else if (s.status === "active" && s.game_key === "crash_rocket") {
      const crashPoint = Number(s.state.crash_point ?? 1);
      multiplier = Math.floor(crashMultiplierAt(new Date(s.started_at).getTime(), Date.now()) * 100) / 100;
      if (multiplier >= crashPoint) {
        mode = "lost";
        multiplier = crashPoint;
      }
    } else if (s.status === "active" && s.step === 0 && s.game_key !== "anda_phodo") {
      // Cashing out before any move = refund of the charged entry.
      multiplier = s.entry_coins > 0 ? s.charged_coins / s.entry_coins : 1;
    }

    const { data, error } = await supabase.rpc("game_settle_session", {
      p_session_id: s.id,
      p_user_id: auth.userId!,
      p_mode: mode,
      p_multiplier: multiplier,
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
    console.error("[games/cashout]", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
