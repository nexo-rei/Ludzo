import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ANDA_REWARDS, BALLOON_MAX_PUMPS, MINES_MULTIPLIERS, TOWER_MULTIPLIERS, balloonMultiplier,
} from "@/lib/games";
import { gameErrorResponse, getWalletCoins, publicSession, type GameSessionRow } from "@/lib/game-server";
import { trackApiRequest } from "@/lib/usage-tracker";

/**
 * One validated move in a step game. The secret outcome is read server-side;
 * the client only sends its choice. Duplicate taps are neutralised by the
 * expected-step check inside game_apply_step.
 */
export async function POST(req: NextRequest) {
  trackApiRequest("api");
  const auth = await requireAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });

  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = typeof body.session_id === "string" ? body.session_id : "";
    const choice = Number(body.choice);
    if (!sessionId || !Number.isInteger(choice)) {
      return NextResponse.json({ success: false, error: "Invalid move." }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: session } = await supabase.from("game_sessions").select("*")
      .eq("id", sessionId).eq("user_id", auth.userId!).maybeSingle();
    if (!session) return NextResponse.json({ success: false, error: "Game session not found." }, { status: 404 });
    const s = session as GameSessionRow;
    if (s.status !== "active") {
      const wallet = await getWalletCoins(supabase, auth.userId!);
      return NextResponse.json({ success: true, data: { session: publicSession(s), coin_balance: wallet.coin_balance } });
    }

    const revealed = { ...(s.revealed ?? {}) } as Record<string, unknown>;
    let newStep = s.step + 1;
    let multiplier = Number(s.current_multiplier);
    let status: "active" | "cashed_out" | "lost" = "active";
    let payout = 0;

    switch (s.game_key) {
      case "loot_mines": {
        if (choice < 0 || choice > 8) return bad("Choose a box from 1 to 9.");
        const opened = Array.isArray(revealed.opened) ? [...(revealed.opened as number[])] : [];
        if (opened.includes(choice)) return bad("That box is already open.");
        opened.push(choice);
        revealed.opened = opened;
        if (choice === Number(s.state.bomb)) {
          status = "lost"; multiplier = 0; revealed.bomb = choice;
        } else {
          multiplier = MINES_MULTIPLIERS[opened.length - 1];
          if (opened.length === 8) { // cleared the board
            status = "cashed_out";
            payout = Math.floor(s.entry_coins * multiplier);
          }
        }
        break;
      }
      case "tower_climb": {
        if (choice < 0 || choice > 2) return bad("Choose a door.");
        const traps = (s.state.traps as number[]) ?? [];
        const path = Array.isArray(revealed.path) ? [...(revealed.path as number[])] : [];
        path.push(choice);
        revealed.path = path;
        if (choice === traps[s.step]) {
          status = "lost"; multiplier = 0; revealed.trap_floor = s.step;
        } else {
          multiplier = TOWER_MULTIPLIERS[s.step];
          if (newStep === 10) {
            status = "cashed_out";
            payout = Math.floor(s.entry_coins * multiplier);
          }
        }
        break;
      }
      case "balloon": {
        // choice is ignored; each call is one pump.
        const pumps = s.step + 1;
        revealed.pumps = pumps;
        if (pumps >= Number(s.state.pop_at ?? BALLOON_MAX_PUMPS + 1)) {
          status = "lost"; multiplier = 0; revealed.popped = true;
        } else {
          multiplier = balloonMultiplier(pumps);
          if (pumps === BALLOON_MAX_PUMPS) {
            status = "cashed_out";
            payout = Math.floor(s.entry_coins * multiplier);
          }
        }
        break;
      }
      case "anda_phodo": {
        if (choice < 0 || choice > 2) return bad("Choose an egg.");
        const eggs = (s.state.eggs as string[]) ?? [];
        const rarity = eggs[choice] ?? "common";
        revealed.picked = choice;
        revealed.rarity = rarity;
        multiplier = 0;
        status = "cashed_out";
        payout = ANDA_REWARDS[rarity] ?? 5;
        break;
      }
      default:
        return bad("This game does not use steps. Cash out instead.");
    }

    const { data, error } = await supabase.rpc("game_apply_step", {
      p_session_id: s.id,
      p_user_id: auth.userId!,
      p_expected_step: s.step,
      p_new_step: newStep,
      p_multiplier: multiplier,
      p_revealed: revealed,
      p_status: status,
      p_payout: payout,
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
    console.error("[games/step]", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

function bad(error: string) {
  return NextResponse.json({ success: false, error }, { status: 400 });
}
