"use client";
import { authHeaders } from "@/lib/client-auth";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useApp } from "@/hooks/useApp";
import { useI18n } from "@/hooks/useI18n";
import { GameArt, CoinArt, BackArrow } from "./GameArt";
import { showToast } from "@/components/ui/Toast";
import { fetchHub, type HubGame } from "./GameHub";
import {
  BALLOON_MAX_PUMPS, CRASH_GROWTH_PER_SEC, CRASH_MAX_MULTIPLIER,
  MINES_MULTIPLIERS, TOWER_MULTIPLIERS, type GameKey,
} from "@/lib/games";

interface Session {
  id: string;
  game_key: GameKey;
  entry_coins: number;
  charged_coins: number;
  free_play: boolean;
  status: "active" | "cashed_out" | "lost" | "expired";
  step: number;
  current_multiplier: number;
  payout_coins: number;
  revealed: Record<string, unknown>;
  started_at: string;
  server_now: string;
  outcome?: Record<string, unknown>;
}

async function post(userId: string, url: string, body: Record<string, unknown>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders(userId) },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({ success: false, error: "Network error" }));
}

export default function GameScreen({ gameKey }: { gameKey: GameKey }) {
  const { userId, refreshWallet } = useApp();
  const { t } = useI18n();
  const [game, setGame] = useState<HubGame | null>(null);
  const [balance, setBalance] = useState(0);
  const [maintenance, setMaintenance] = useState(false);
  const [entry, setEntry] = useState<number>(10);
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [crashMult, setCrashMult] = useState(1);
  const clockOffset = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return;
    const hub = await fetchHub(userId);
    if (!hub) return;
    setBalance(hub.coin_balance);
    setMaintenance(hub.maintenance);
    const g = hub.games.find((x) => x.key === gameKey) ?? null;
    setGame(g);
    if (g && g.entry_tiers.length) setEntry((prev) => (g.entry_tiers.includes(prev) ? prev : g.entry_tiers[0]));
    const active = hub.active_sessions.find((s) => s.game_key === gameKey) as Session | undefined;
    if (active) {
      clockOffset.current = new Date(active.server_now).getTime() - Date.now();
      setSession(active);
    }
  }, [userId, gameKey]);

  useEffect(() => { load(); }, [load]);

  // Crash animation (cosmetic — server clock decides the real multiplier).
  useEffect(() => {
    if (gameKey !== "crash_rocket" || session?.status !== "active") return;
    const started = new Date(session.started_at).getTime();
    const tick = () => {
      const secs = Math.max(0, (Date.now() + clockOffset.current - started) / 1000);
      setCrashMult(Math.min(CRASH_MAX_MULTIPLIER, Math.exp(CRASH_GROWTH_PER_SEC * secs)));
    };
    tick();
    const id = setInterval(tick, 50);
    return () => clearInterval(id);
  }, [gameKey, session?.id, session?.status, session?.started_at]);

  const apply = useCallback((data: { session: Session; coin_balance: number }) => {
    clockOffset.current = new Date(data.session.server_now).getTime() - Date.now();
    setSession(data.session);
    setBalance(data.coin_balance);
    refreshWallet();
    if (data.session.status === "cashed_out" && data.session.payout_coins > 0) {
      showToast(`🎉 +${data.session.payout_coins.toLocaleString()} Coins!`, "success");
    } else if (data.session.status === "lost") {
      showToast(t("games_you_lost"), "error");
    }
  }, [refreshWallet, t]);

  const start = async () => {
    if (!userId || busy) return;
    setBusy(true);
    const data = await post(userId, "/api/games/start", {
      game: gameKey,
      entry: gameKey === "anda_phodo" ? 0 : entry,
      idempotency_key: `${gameKey}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    });
    setBusy(false);
    if (data.success) { setCrashMult(1); apply(data.data); }
    else showToast(data.error ?? "Error", "error");
  };

  const step = async (choice: number) => {
    if (!userId || !session || busy || session.status !== "active") return;
    setBusy(true);
    const data = await post(userId, "/api/games/step", { session_id: session.id, choice });
    setBusy(false);
    if (data.success) apply(data.data);
    else showToast(data.error ?? "Error", "error");
  };

  const cashout = async () => {
    if (!userId || !session || busy || session.status !== "active") return;
    setBusy(true);
    const data = await post(userId, "/api/games/cashout", { session_id: session.id });
    setBusy(false);
    if (data.success) apply(data.data);
    else showToast(data.error ?? "Error", "error");
  };

  const potential = useMemo(() => {
    if (!session) return 0;
    const mult = gameKey === "crash_rocket" ? crashMult : session.current_multiplier;
    return Math.floor(session.entry_coins * mult);
  }, [session, crashMult, gameKey]);

  if (!game) {
    return <div className="mx-auto w-full max-w-app px-4 pt-10 hub-pad-bottom-lg"><div className="h-64 animate-pulse rounded-3xl bg-white/5" /></div>;
  }

  const off = maintenance || !game.enabled || game.maintenance;
  const active = session?.status === "active";
  const settled = session && session.status !== "active";
  const freeLeft = Math.max(0, game.free_plays - game.free_used_today);

  return (
    <div className="mx-auto w-full max-w-app px-4 pt-5 hub-pad-bottom-lg">
      <div className="sticky top-2 z-30 flex items-center justify-between gap-2">
        <Link href="/games" className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-white/15 bg-slate-950/80 px-4 py-3 text-base font-black text-white backdrop-blur active:scale-95">
          <BackArrow /> Wapas
        </Link>
        <span className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border border-amber-300/30 bg-slate-950/80 px-4 py-3 text-base font-black text-amber-300 backdrop-blur">
          <CoinArt size={20} /> {balance.toLocaleString()}
        </span>
      </div>

      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
        className={`relative mt-3 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br ${game.gradient} p-5`}>
        <motion.span className="pointer-events-none absolute -right-2 -bottom-4 opacity-30"
          animate={{ y: [0, -8, 0], rotate: [0, 5, 0] }} transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}>
          <GameArt game={gameKey} size={130} />
        </motion.span>
        <GameArt game={gameKey} size={76} />
        <h1 className="mt-2 text-2xl font-black text-white">{game.name}</h1>
        <p className="mt-1 max-w-[85%] text-sm text-slate-200/90">{game.howTo}</p>
        <div className="mt-4 flex items-center gap-2 text-sm font-black text-amber-300">
          <CoinArt size={18} /> {balance.toLocaleString()} Coins
          {freeLeft > 0 && gameKey !== "anda_phodo" && (
            <span className="rounded-full bg-emerald-500/25 px-2 py-0.5 text-[10px] text-emerald-200">🎁 {freeLeft} FREE</span>
          )}
        </div>
      </motion.div>

      <details className="mt-4 rounded-2xl border border-white/10 bg-slate-950/50 px-4 py-3">
        <summary className="min-h-11 cursor-pointer list-none text-base font-black text-purple-200">
          ❓ Kaise Khele? (tap karo)
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-slate-300">
          <li>{gameKey === "anda_phodo" ? "Start dabao — entry bilkul FREE hai." : "Entry Coins chuno, phir Start dabao."}</li>
          <li>{game.howTo}</li>
          <li>{gameKey === "anda_phodo" ? "Ek anda chuno, jo nikla woh Coins tumhare!" : "Jeet pakki karni ho toh bada Cash Out button dabao — Coins seedha balance mein."}</li>
          <li>Bahar nikalna ho toh upar wala bada <b>Wapas</b> button dabao.</li>
        </ol>
      </details>

      {off && (
        <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-200">
          🛠️ {t("games_maintenance")}
        </div>
      )}

      {/* Board */}
      <div className="mt-5 rounded-3xl border border-white/10 bg-slate-950/50 p-4">
        {gameKey === "loot_mines" && <MinesBoard session={session} busy={busy} onPick={step} />}
        {gameKey === "tower_climb" && <TowerBoard session={session} busy={busy} onPick={step} />}
        {gameKey === "balloon" && <BalloonBoard session={session} />}
        {gameKey === "anda_phodo" && <AndaBoard session={session} busy={busy} onPick={step} />}
        {gameKey === "crash_rocket" && <CrashBoard session={session} mult={crashMult} />}

        <AnimatePresence>
          {settled && (
            <motion.div initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
              className={`mt-4 rounded-2xl px-4 py-3 text-center font-black ${
                session!.payout_coins > 0 ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}>
              {session!.payout_coins > 0
                ? `🎉 ${t("games_you_won")} +${session!.payout_coins.toLocaleString()} Coins`
                : `💥 ${t("games_you_lost")}`}
              {gameKey === "anda_phodo" && typeof session!.revealed.rarity === "string" && (
                <div className="mt-0.5 text-sm capitalize">{String(session!.revealed.rarity)} pet!</div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Controls */}
      {!active && (
        <div className="mt-5">
          {gameKey !== "anda_phodo" && (
            <>
              <p className="text-xs font-black tracking-wider text-slate-400 uppercase">{t("games_entry")}</p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {game.entry_tiers.map((tier) => (
                  <button key={tier} onClick={() => setEntry(tier)}
                    className={`rounded-2xl border px-2 py-3 text-sm font-black transition ${
                      entry === tier
                        ? "border-amber-300 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-white/5 text-slate-300"}`}>
                    {tier}
                  </button>
                ))}
              </div>
            </>
          )}
          <motion.button whileTap={{ scale: 0.97 }} disabled={busy || off} onClick={start}
            className="mt-4 w-full rounded-2xl bg-gradient-to-r from-purple-500 to-fuchsia-600 py-4 text-base font-black text-white shadow-lg shadow-purple-900/40 disabled:opacity-50">
            {busy ? "Ruko…" : settled ? "🔁 Phir Se Khelo" : "▶️ Game Start Karo"}
          </motion.button>
          {game.daily_limit > 0 && (
            <p className="mt-2 text-center text-[11px] text-slate-500">
              {game.plays_today}/{game.daily_limit} {t("games_plays_today")}
            </p>
          )}
        </div>
      )}

      {active && (
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
            <span className="text-xs font-bold tracking-wider text-slate-400 uppercase">{t("games_current_win")}</span>
            <span className="text-lg font-black text-emerald-300">
              {potential.toLocaleString()} Coins
              <span className="ml-2 text-sm text-slate-400">
                {(gameKey === "crash_rocket" ? crashMult : session!.current_multiplier).toFixed(2)}x
              </span>
            </span>
          </div>
          {gameKey === "balloon" && (
            <motion.button whileTap={{ scale: 0.97 }} disabled={busy} onClick={() => step(0)}
              className="w-full rounded-2xl bg-gradient-to-r from-pink-500 to-rose-600 py-4 text-base font-black text-white disabled:opacity-50">
              🎈 {t("games_pump")} ({session!.step}/{BALLOON_MAX_PUMPS})
            </motion.button>
          )}
          {gameKey !== "anda_phodo" && (
            <motion.button whileTap={{ scale: 0.97 }} disabled={busy} onClick={cashout}
              className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 py-4 text-base font-black text-white shadow-lg shadow-emerald-900/40 disabled:opacity-50">
              💰 Cash Out — {potential.toLocaleString()} Coins Le Lo
            </motion.button>
          )}
        </div>
      )}

      <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">{t("games_playable_note")}</p>
    </div>
  );
}

function MinesBoard({ session, busy, onPick }: { session: Session | null; busy: boolean; onPick: (i: number) => void }) {
  const opened = (session?.revealed.opened as number[] | undefined) ?? [];
  const bomb = session?.status !== "active" ? Number(session?.outcome?.bomb ?? session?.revealed.bomb ?? -1) : -1;
  return (
    <div>
      <div className="grid grid-cols-3 gap-2.5">
        {Array.from({ length: 9 }, (_, i) => {
          const isOpen = opened.includes(i);
          const isBomb = i === bomb;
          return (
            <motion.button key={i} whileTap={{ scale: 0.93 }} disabled={!session || session.status !== "active" || busy || isOpen}
              onClick={() => onPick(i)}
              className={`flex aspect-square items-center justify-center rounded-2xl border text-3xl transition ${
                isBomb ? "border-rose-400 bg-rose-500/30"
                : isOpen ? "border-amber-300/50 bg-amber-400/20"
                : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
              {isBomb ? "💣" : isOpen ? "🪙" : "📦"}
            </motion.button>
          );
        })}
      </div>
      <MultiplierLadder values={MINES_MULTIPLIERS} step={session?.step ?? 0} />
    </div>
  );
}

function TowerBoard({ session, busy, onPick }: { session: Session | null; busy: boolean; onPick: (i: number) => void }) {
  const path = (session?.revealed.path as number[] | undefined) ?? [];
  const traps = (session?.outcome?.traps as number[] | undefined) ?? [];
  const currentFloor = session?.status === "active" ? session.step : -1;
  return (
    <div className="space-y-1.5">
      {Array.from({ length: 10 }, (_, idx) => 9 - idx).map((floor) => (
        <div key={floor} className="flex items-center gap-2">
          <span className={`w-14 text-right text-[11px] font-black ${floor === currentFloor ? "text-amber-300" : "text-slate-500"}`}>
            {TOWER_MULTIPLIERS[floor].toFixed(2)}x
          </span>
          <div className="grid flex-1 grid-cols-3 gap-1.5">
            {[0, 1, 2].map((door) => {
              const chosen = path[floor] === door;
              const isTrap = traps[floor] === door && session?.status !== "active";
              return (
                <motion.button key={door} whileTap={{ scale: 0.94 }}
                  disabled={floor !== currentFloor || busy}
                  onClick={() => onPick(door)}
                  className={`rounded-xl border py-1.5 text-lg transition ${
                    isTrap ? "border-rose-400 bg-rose-500/30"
                    : chosen ? "border-emerald-300/60 bg-emerald-400/20"
                    : floor === currentFloor ? "border-purple-300/50 bg-purple-500/20"
                    : "border-white/5 bg-white/[0.03] opacity-60"}`}>
                  {isTrap ? "🪤" : chosen ? "✅" : "🚪"}
                </motion.button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function BalloonBoard({ session }: { session: Session | null }) {
  const pumps = session?.step ?? 0;
  const popped = session?.status === "lost";
  const size = 90 + pumps * 11;
  return (
    <div className="flex min-h-56 flex-col items-center justify-center py-4">
      <motion.div
        animate={popped ? { scale: [1.3, 0.4], rotate: [0, -18] } : { scale: 1, y: [0, -6, 0] }}
        transition={popped ? { duration: 0.35 } : { duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        className="drop-shadow-[0_18px_28px_rgba(244,63,94,0.35)]"
      >
        {popped ? <span style={{ fontSize: 84, lineHeight: 1 }}>💥</span> : <GameArt game="balloon" size={size} />}
      </motion.div>
      <p className="mt-3 text-sm font-bold text-slate-400">
        {pumps} pumps · {session ? `${session.current_multiplier.toFixed(2)}x` : "1.00x"}
      </p>
    </div>
  );
}

function AndaBoard({ session, busy, onPick }: { session: Session | null; busy: boolean; onPick: (i: number) => void }) {
  const picked = session?.revealed.picked as number | undefined;
  const eggs = (session?.outcome?.eggs as string[] | undefined) ?? [];
  const petEmoji: Record<string, string> = { common: "🐣", rare: "🦉", epic: "🦄", legendary: "🐲", mythic: "👑" };
  return (
    <div className="grid grid-cols-3 gap-3 py-3">
      {[0, 1, 2].map((i) => (
        <motion.button key={i}
          animate={session?.status === "active" ? { rotate: [0, -5, 5, 0], y: [0, -4, 0] } : {}}
          transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.25 }}
          whileTap={{ scale: 0.92 }}
          disabled={!session || session.status !== "active" || busy}
          onClick={() => onPick(i)}
          className={`flex aspect-[3/4] flex-col items-center justify-center rounded-3xl border text-6xl ${
            picked === i ? "border-amber-300 bg-amber-400/20" : "border-white/10 bg-white/5"}`}>
          {session?.status !== "active" && session && eggs[i] ? petEmoji[eggs[i]] ?? "🐣" : "🥚"}
          {session?.status !== "active" && session && eggs[i] && (
            <span className="mt-1 text-[10px] font-black tracking-wide text-slate-300 uppercase">{eggs[i]}</span>
          )}
        </motion.button>
      ))}
    </div>
  );
}

function CrashBoard({ session, mult }: { session: Session | null; mult: number }) {
  const crashed = session?.status === "lost";
  const crashPoint = Number(session?.outcome?.crash_point ?? 0);
  const shown = crashed && crashPoint ? crashPoint : mult;
  const progress = Math.min(100, (Math.log(Math.max(1, shown)) / Math.log(CRASH_MAX_MULTIPLIER)) * 100);
  return (
    <div className="relative min-h-56 overflow-hidden rounded-2xl bg-gradient-to-b from-slate-900 to-indigo-950 px-4 py-5">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} className="absolute h-1 w-1 animate-pulse rounded-full bg-white/70"
          style={{ left: `${(i * 37) % 96}%`, top: `${(i * 23) % 80}%`, animationDelay: `${i * 0.18}s` }} />
      ))}
      <motion.div
        animate={crashed ? { x: 0, y: 26, rotate: 38, opacity: 0.75 } : { x: progress * 1.6, y: -progress * 0.9, rotate: -8 }}
        transition={{ type: "spring", stiffness: 60, damping: 14 }}
        className="absolute bottom-14 left-6 drop-shadow-[0_10px_24px_rgba(56,189,248,0.5)]"
      >
        {crashed ? <span className="text-6xl">💥</span> : <GameArt game="crash_rocket" size={84} />}
      </motion.div>
      <div className="relative text-center">
        <p className={`text-5xl font-black tabular-nums ${crashed ? "text-rose-400" : "text-white"}`}>
          {shown.toFixed(2)}x
        </p>
        <p className="mt-1 text-xs font-bold tracking-widest text-slate-400 uppercase">
          {crashed ? "Crashed!" : session?.status === "active" ? "Cash out se pehle crash na ho jaye…" : "Ready to launch"}
        </p>
      </div>
    </div>
  );
}

function MultiplierLadder({ values, step }: { values: number[]; step: number }) {
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-1.5">
      {values.map((v, i) => (
        <span key={v} className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
          i < step ? "bg-amber-400/25 text-amber-200" : "bg-white/5 text-slate-500"}`}>
          {v.toFixed(2)}x
        </span>
      ))}
    </div>
  );
}
