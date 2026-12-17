import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { trackApiRequest } from "@/lib/usage-tracker";

// BUGS FIXED:
// 1. User lookup was .eq("telegram_id", auth.userId!) — corrected to .eq("id", auth.userId!)
// 2. Frontend sends ?filter=X but this API was reading ?type=X — aligned to read "filter"
//    and mapped the frontend filter values (deposit, withdrawal, ad_reward, task_reward,
//    referral_commission) to the correct DB queries.

export async function GET(req: NextRequest) {
  // Cloudflare quota counter — in-memory batched, per-request DB write nahi hota
  trackApiRequest("api");
  const auth = await requireAuth(req);
  if (!auth.ok)
    return NextResponse.json(
      { success: false, error: auth.error },
      { status: 401 }
    );

  try {
    const url = new URL(req.url);

    // ✅ FIXED: frontend sends "filter" param, not "type"
    const filter = url.searchParams.get("filter");
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1"));
    const limit = 20;
    const offset = (page - 1) * limit;

    const supabase = createAdminClient();

    // ✅ FIXED: look up by id (UUID), not telegram_id
    const { data: user } = await supabase
      .from("users")
      .select("id")
      .eq("id", auth.userId!)
      .maybeSingle();

    if (!user)
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 }
      );

    let query = supabase
      .from("transactions")
      .select("*", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    // ✅ FIXED: filter values now match what the frontend actually sends
    if (filter === "coins") query = query.eq("currency", "coins");
    else if (filter === "usdt") query = query.eq("currency", "usdt");
    else if (filter === "deposit") query = query.eq("type", "deposit");
    else if (filter === "withdrawal") query = query.in("type", ["withdrawal", "ludo_won_withdrawal"]);
    else if (filter === "games") query = query.in("type", ["game_stake", "game_payout"]);
    else if (filter === "ad_reward") query = query.eq("type", "ad_reward");
    else if (filter === "task_reward") query = query.eq("type", "task_reward");
    else if (filter === "referral_commission")
      query = query.in("type", ["referral_bonus", "referral_commission"]);

    const { data, count, error } = await query;
    if (error) throw error;

    return NextResponse.json({
      success: true,
      data: { items: data ?? [], total: count ?? 0, page, limit },
    });
  } catch (err) {
    console.error("[wallet/history]", err);
    return NextResponse.json(
      { success: false, error: "Server error" },
      { status: 500 }
    );
  }
}
