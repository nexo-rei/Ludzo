"use client";
import { authHeaders } from "@/lib/client-auth";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useApp } from "@/hooks/useApp";
import { useI18n } from "@/hooks/useI18n";
import { GameArt, CoinArt, BackArrow } from "./GameArt";
import type { GameKey } from "@/lib/games";
import { showToast } from "@/components/ui/Toast";

export interface HubGame {
  key: string;
  name: string;
  emoji: string;
  tagline: string;
  howTo: string;
  gradient: string;
  enabled: boolean;
  maintenance: boolean;
  entry_tiers: number[];
  daily_limit: number;
  free_plays: number;
  max_payout: number;
  plays_today: number;
  free_used_today: number;
}

export interface HubData {
  maintenance: boolean;
  maintenance_message: string;
  coin_balance: number;
  games: HubGame[];
  active_sessions: Array<Record<string, unknown>>;
  recent_sessions: Array<Record<string, unknown>>;
}

export async function fetchHub(userId: string): Promise<HubData | null> {
  const res = await fetch("/api/games", { headers: { ...authHeaders(userId) }, cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!data?.success) {
    showToast(data?.error ?? "Games load nahi hue", "error");
    return null;
  }
  return data.data as HubData;
}

export default function GameHub() {
  const { userId, refreshWallet } = useApp();
  const { t } = useI18n();
  const [hub, setHub] = useState<HubData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) return;
    const data = await fetchHub(userId);
    setHub(data);
    setLoading(false);
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="mx-auto w-full max-w-app px-4 pt-4 hub-pad-bottom-lg">
      <Link href="/home" className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-base font-black text-white active:scale-95">
        <BackArrow /> Wapas Home
      </Link>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
        <p className="text-[11px] font-black tracking-[0.25em] text-purple-300 uppercase">
          {t("games_kicker")}
        </p>
        <h1 className="mt-1 text-3xl font-black text-white">{t("games_title")}</h1>
        <p className="mt-1 text-sm text-slate-400">{t("games_subtitle")}</p>

        <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-slate-950/50 px-4 py-3">
          <span className="text-xs font-bold tracking-wider text-slate-400 uppercase">
            {t("games_balance")}
          </span>
          <span className="flex items-center gap-1.5 text-lg font-black text-amber-300">
            <CoinArt size={20} /> {(hub?.coin_balance ?? 0).toLocaleString()}
            <span className="text-xs font-bold text-slate-400">Coins</span>
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{t("games_playable_note")}</p>
      </motion.div>

      {hub?.maintenance && (
        <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-200">
          🛠️ {hub.maintenance_message}
        </div>
      )}

      {loading ? (
        <div className="mt-6 grid grid-cols-2 gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-3xl bg-white/5" />
          ))}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3">
          {(hub?.games ?? []).map((game, i) => {
            const off = hub?.maintenance || !game.enabled || game.maintenance;
            const freeLeft = Math.max(0, game.free_plays - game.free_used_today);
            return (
              <motion.div
                key={game.key}
                initial={{ opacity: 0, y: 18, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: i * 0.07, type: "spring", stiffness: 260, damping: 24 }}
                className={i === 0 ? "col-span-2" : ""}
              >
                <Link
                  href={off ? "#" : `/games/${game.key}`}
                  aria-disabled={off}
                  onClick={(e) => { if (off) { e.preventDefault(); showToast(t("games_maintenance"), "warning"); } }}
                  className={`group relative block overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br ${game.gradient} p-4 ${off ? "opacity-55" : ""}`}
                >
                  <motion.span
                    className="pointer-events-none absolute -right-2 -bottom-3 opacity-30"
                    animate={{ y: [0, -6, 0], rotate: [0, 4, 0] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut", delay: i * 0.3 }}
                  >
                    <GameArt game={game.key as GameKey} size={110} />
                  </motion.span>
                  <GameArt game={game.key as GameKey} size={64} />
                  <h2 className="mt-2 text-lg font-black text-white">{game.name}</h2>
                  <p className="mt-0.5 min-h-10 text-xs leading-relaxed text-slate-200/90">{game.tagline}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {off ? (
                      <span className="rounded-full bg-black/40 px-2.5 py-1 text-[10px] font-black tracking-wide text-amber-200">
                        🛠️ {t("games_maintenance")}
                      </span>
                    ) : game.key === "anda_phodo" ? (
                      <span className="rounded-full bg-emerald-500/25 px-2.5 py-1 text-[10px] font-black tracking-wide text-emerald-200">
                        FREE · {Math.max(0, game.daily_limit - game.plays_today)}/{game.daily_limit} {t("games_left_today")}
                      </span>
                    ) : (
                      <>
                        <span className="rounded-full bg-black/40 px-2.5 py-1 text-[10px] font-black tracking-wide text-slate-100">
                          {Math.min(...game.entry_tiers)}–{Math.max(...game.entry_tiers)} Coins
                        </span>
                        {freeLeft > 0 && (
                          <span className="rounded-full bg-emerald-500/25 px-2.5 py-1 text-[10px] font-black tracking-wide text-emerald-200">
                            🎁 {freeLeft} FREE
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}

      {(hub?.recent_sessions?.length ?? 0) > 0 && (
        <div className="mt-8">
          <h3 className="text-sm font-black tracking-wider text-slate-300 uppercase">{t("games_recent")}</h3>
          <div className="mt-3 space-y-2">
            {hub!.recent_sessions.slice(0, 6).map((s) => (
              <div key={String(s.id)} className="flex items-center justify-between rounded-2xl border border-white/5 bg-slate-950/40 px-4 py-2.5 text-sm">
                <span className="font-bold text-slate-200">
                  
                  {hub!.games.find((g) => g.key === s.game_key)?.name ?? String(s.game_key)}
                </span>
                <span className={Number(s.payout_coins) > 0 ? "font-black text-emerald-300" : "font-bold text-slate-500"}>
                  {Number(s.payout_coins) > 0 ? `+${Number(s.payout_coins).toLocaleString()}` : `-${Number(s.charged_coins).toLocaleString()}`} Coins
                </span>
              </div>
            ))}
          </div>
          <button onClick={() => { load(); refreshWallet(); }} className="mt-4 text-xs font-bold text-purple-300">
            ↻ {t("retry")}
          </button>
        </div>
      )}
    </div>
  );
}
