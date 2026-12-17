import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth";
import { isSuperAdmin, moderatorForbidden } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAction } from "@/lib/admin-log";
import { transitionStatus } from "@/lib/db-write";
import { COINS_PER_USDT } from "@/lib/economy";
import { getSettings } from "@/lib/settings";

export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  if (!isSuperAdmin(auth.role)) return moderatorForbidden();

  try {
    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1"));
    const limit = 20;
    const offset = (page - 1) * limit;
    const status = url.searchParams.get("status") ?? "all";

    const supabase = createAdminClient();
    let query = supabase
      .from("deposits")
      .select("id, user_id, amount, status, created_at, completed_at, binance_order_id, binance_transaction_id", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (status !== "all") query = query.eq("status", status);

    const { data: deposits, count, error } = await query;
    if (error) throw error;

    const userIds = [...new Set((deposits ?? []).map((d) => d.user_id))];
    let userMap: Record<string, { first_name: string; username?: string; telegram_id: string }> = {};
    if (userIds.length > 0) {
      const { data: users } = await supabase
        .from("users").select("id, first_name, username, telegram_id").in("id", userIds);
      userMap = Object.fromEntries((users ?? []).map((u) => [u.id, u]));
    }

    const items = (deposits ?? []).map((d) => ({ ...d, user: userMap[d.user_id] ?? null }));
    return NextResponse.json({ success: true, data: { items, total: count ?? 0, page, limit } });
  } catch (err) {
    console.error("[admin/deposits GET]", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  if (!isSuperAdmin(auth.role)) return moderatorForbidden();

  try {
    const body = await req.json();
    const { deposit_id, action } = body as { deposit_id: string; action: "approve" | "reject" };

    if (!deposit_id || !action) {
      return NextResponse.json({ success: false, error: "deposit_id and action required" }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: deposit, error: readErr } = await supabase
      .from("deposits").select("*").eq("id", deposit_id).maybeSingle();
    if (readErr) return NextResponse.json({ success: false, error: readErr.message }, { status: 500 });
    if (!deposit) return NextResponse.json({ success: false, error: "Deposit not found" }, { status: 404 });

    const now = new Date().toISOString();

    if (action === "approve") {
      if (deposit.status !== "pending") {
        return NextResponse.json({ success: false, error: `Cannot approve deposit with status ${deposit.status}` }, { status: 400 });
      }
      const updated = await transitionStatus(supabase, "deposits", deposit_id, ["pending"], {
        status: "completed",
        completed_at: now,
        reviewed_by: auth.adminId ?? null,
        updated_at: now,
      });
      if (!updated.ok) {
        return NextResponse.json({ success: false, error: `Approve failed: ${updated.error}` }, { status: 500 });
      }
      // Deposits buy PLAYABLE Coins (never USDT/Won Coins). Use the same
      // idempotent RPC as the payment webhook so admin approval + a later
      // webhook cannot double-credit.
      const coinAmount = Number(deposit.coin_amount) > 0
        ? Number(deposit.coin_amount)
        : Math.round(Number(deposit.usdt_amount ?? deposit.amount ?? 0) * COINS_PER_USDT);
      const { error: creditErr } = await supabase.rpc("credit_playable_coins_for_deposit", {
        p_deposit_id: deposit_id,
        p_user_id: deposit.user_id,
        p_coin_amount: coinAmount,
        p_payment_id: deposit.payment_id ?? null,
      });
      if (creditErr) {
        return NextResponse.json({
          success: true,
          warning: `Marked completed, but playable Coin credit failed: ${creditErr.message}`,
        });
      }
      const settings = await getSettings(supabase);
      await supabase.rpc("settle_referral_playable_coins", {
        p_referee_id: deposit.user_id,
        p_deposit_coin_amount: coinAmount,
        p_commission_pct: settings.referral_commission_pct,
      });
    } else if (action === "reject") {
      const updated = await transitionStatus(supabase, "deposits", deposit_id, ["pending"], {
        status: "failed",
        reviewed_by: auth.adminId ?? null,
        updated_at: now,
      });
      if (!updated.ok) {
        return NextResponse.json({ success: false, error: `Reject failed: ${updated.error}` }, { status: 500 });
      }
    } else {
      return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
    }

    await logAdminAction(supabase, {
      adminId: auth.adminId,
      action: `deposit_${action}`,
      targetType: "deposit",
      targetId: deposit_id,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[admin/deposits PATCH]", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
