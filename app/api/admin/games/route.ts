import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/auth";
import { isSuperAdmin, moderatorForbidden } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAction } from "@/lib/admin-log";
import { isGameKey } from "@/lib/games";

/** Admin games management: toggles, limits, recent sessions, per-game totals. */
export async function GET(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  if (!isSuperAdmin(auth.role)) return moderatorForbidden();

  try {
    const supabase = createAdminClient();
    const [settingsRes, globalRes, sessionsRes] = await Promise.all([
      supabase.from("game_settings").select("*").order("game_key"),
      supabase.from("settings").select("key, value")
        .in("key", ["games_maintenance_mode", "games_maintenance_message"]),
      supabase.from("game_sessions")
        .select("id, user_id, game_key, entry_coins, charged_coins, free_play, status, current_multiplier, payout_coins, created_at, settled_at")
        .order("created_at", { ascending: false }).limit(500),
    ]);
    if (settingsRes.error) throw settingsRes.error;

    const global: Record<string, string> = {};
    (globalRes.data ?? []).forEach((r) => { global[r.key] = r.value; });

    const totals: Record<string, { plays: number; wagered: number; paid: number; active: number }> = {};
    for (const s of sessionsRes.data ?? []) {
      const t = (totals[s.game_key] ??= { plays: 0, wagered: 0, paid: 0, active: 0 });
      t.plays += 1;
      t.wagered += Number(s.charged_coins ?? 0);
      t.paid += Number(s.payout_coins ?? 0);
      if (s.status === "active") t.active += 1;
    }

    return NextResponse.json({
      success: true,
      data: {
        games: settingsRes.data ?? [],
        games_maintenance_mode: global.games_maintenance_mode === "true",
        games_maintenance_message: global.games_maintenance_message ?? "",
        totals,
        recent_sessions: (sessionsRes.data ?? []).slice(0, 50),
      },
    });
  } catch (err) {
    console.error("[admin/games]", err);
    return NextResponse.json({ success: false, error: "Server error — run sql/12 first?" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
  if (!isSuperAdmin(auth.role)) return moderatorForbidden();

  try {
    const body = await req.json().catch(() => ({}));
    const supabase = createAdminClient();

    // Global games maintenance (existing settings system).
    if (typeof body.games_maintenance_mode === "boolean") {
      const upserts = [
        { key: "games_maintenance_mode", value: String(body.games_maintenance_mode) },
        ...(typeof body.games_maintenance_message === "string"
          ? [{ key: "games_maintenance_message", value: body.games_maintenance_message.slice(0, 200) }]
          : []),
      ];
      const { error } = await supabase.from("settings").upsert(upserts, { onConflict: "key" });
      if (error) throw error;
    }

    // Per-game controls.
    if (isGameKey(body.game_key)) {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
      if (typeof body.maintenance === "boolean") patch.maintenance = body.maintenance;
      if (Array.isArray(body.entry_tiers)) {
        const tiers = [...new Set((body.entry_tiers as unknown[]).map((x) => Number(x)))]
          .filter((n) => Number.isInteger(n) && n >= 0 && n <= 1000)
          .sort((a, b) => a - b);
        if (tiers.length === 0) {
          return NextResponse.json({ success: false, error: "Entry tiers cannot be empty." }, { status: 400 });
        }
        patch.entry_tiers = tiers;
      }
      for (const field of ["daily_limit", "free_plays", "max_payout"] as const) {
        if (body[field] !== undefined) {
          const v = Number(body[field]);
          if (!Number.isInteger(v) || v < 0 || v > 100000) {
            return NextResponse.json({ success: false, error: `Invalid ${field}.` }, { status: 400 });
          }
          patch[field] = v;
        }
      }
      const { error } = await supabase.from("game_settings").update(patch).eq("game_key", body.game_key);
      if (error) throw error;
    }

    await logAdminAction(supabase, {
      adminId: auth.adminId,
      action: "games_settings_update",
      details: body,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[admin/games POST]", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
