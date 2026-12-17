"use client";

import { useCallback, useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { showToast } from "@/components/ui/Toast";
import { GAME_META, type GameKey } from "@/lib/games";

interface GameSetting {
  game_key: GameKey;
  enabled: boolean;
  maintenance: boolean;
  entry_tiers: number[];
  daily_limit: number;
  free_plays: number;
  max_payout: number;
}
interface Totals { plays: number; wagered: number; paid: number; active: number }
interface SessionRow {
  id: string; user_id: string; game_key: string; entry_coins: number;
  charged_coins: number; free_play: boolean; status: string;
  current_multiplier: number; payout_coins: number; created_at: string;
}

const getToken = () => (typeof window !== "undefined" ? localStorage.getItem("ludzo_admin_token") ?? "" : "");

export default function AdminGamesPage() {
  const [games, setGames] = useState<GameSetting[]>([]);
  const [totals, setTotals] = useState<Record<string, Totals>>({});
  const [recent, setRecent] = useState<SessionRow[]>([]);
  const [globalMaintenance, setGlobalMaintenance] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/games", { headers: { Authorization: `Bearer ${getToken()}` } });
    const data = await res.json().catch(() => null);
    if (data?.success) {
      setGames(data.data.games);
      setTotals(data.data.totals);
      setRecent(data.data.recent_sessions);
      setGlobalMaintenance(data.data.games_maintenance_mode);
      setMessage(data.data.games_maintenance_message ?? "");
    } else {
      showToast(data?.error ?? "Failed to load games", "error");
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (body: Record<string, unknown>, label: string) => {
    setSaving(label);
    const res = await fetch("/api/admin/games", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    setSaving(null);
    if (data?.success) { showToast("Saved", "success"); load(); }
    else showToast(data?.error ?? "Save failed", "error");
  };

  const patchLocal = (key: GameKey, patch: Partial<GameSetting>) =>
    setGames((prev) => prev.map((g) => (g.game_key === key ? { ...g, ...patch } : g)));

  return (
    <AdminShell title="Games">
      <div className="space-y-6 p-4 sm:p-6">
        <div>
          <h1 className="text-2xl font-black text-white">🎮 Single-Player Games</h1>
          <p className="mt-1 text-sm text-gray-400">
            Games playable Coins par chalte hain — jeet kabhi Won Coins / withdrawable nahi banti.
          </p>
        </div>

        <section className="rounded-2xl border border-[#2a2a2a] bg-[#141414] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-black text-white">Games Maintenance Mode</h2>
              <p className="text-xs text-gray-500">ON karte hi saare games band — API bhi reject karegi.</p>
            </div>
            <Toggle
              on={globalMaintenance}
              onChange={(v) => { setGlobalMaintenance(v); save({ games_maintenance_mode: v, games_maintenance_message: message }, "global"); }}
            />
          </div>
          <div className="mt-3 flex gap-2">
            <input value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder="Maintenance message users ko dikhega"
              className="flex-1 rounded-xl border border-[#333] bg-[#0d0d0d] px-3 py-2 text-sm text-white" />
            <button disabled={saving === "global"}
              onClick={() => save({ games_maintenance_mode: globalMaintenance, games_maintenance_message: message }, "global")}
              className="rounded-xl bg-[#23856C] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              Save
            </button>
          </div>
        </section>

        {loading ? (
          <div className="h-64 animate-pulse rounded-2xl bg-white/5" />
        ) : games.map((g) => {
          const meta = GAME_META[g.game_key];
          const t = totals[g.game_key] ?? { plays: 0, wagered: 0, paid: 0, active: 0 };
          return (
            <section key={g.game_key} className="rounded-2xl border border-[#2a2a2a] bg-[#141414] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-black text-white">{meta?.emoji} {meta?.name ?? g.game_key}</h2>
                <div className="flex items-center gap-5 text-xs font-bold text-gray-400">
                  <label className="flex items-center gap-2">ON
                    <Toggle on={g.enabled} onChange={(v) => { patchLocal(g.game_key, { enabled: v }); save({ game_key: g.game_key, enabled: v }, g.game_key); }} />
                  </label>
                  <label className="flex items-center gap-2">Maintenance
                    <Toggle on={g.maintenance} onChange={(v) => { patchLocal(g.game_key, { maintenance: v }); save({ game_key: g.game_key, maintenance: v }, g.game_key); }} />
                  </label>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
                {[
                  ["Plays (recent 500)", t.plays],
                  ["Wagered Coins", t.wagered],
                  ["Paid Coins", t.paid],
                  ["Active now", t.active],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl bg-[#0d0d0d] px-3 py-2.5">
                    <div className="text-base font-black text-white">{Number(value).toLocaleString()}</div>
                    <div className="text-[10px] font-bold tracking-wide text-gray-500 uppercase">{label}</div>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label="Entry tiers (comma)">
                  <input defaultValue={g.entry_tiers.join(",")}
                    onBlur={(e) => {
                      const tiers = e.target.value.split(",").map((x) => Number(x.trim())).filter((n) => Number.isInteger(n));
                      patchLocal(g.game_key, { entry_tiers: tiers });
                      save({ game_key: g.game_key, entry_tiers: tiers }, g.game_key);
                    }}
                    className="w-full rounded-xl border border-[#333] bg-[#0d0d0d] px-3 py-2 text-sm text-white" />
                </Field>
                <NumField label="Daily limit / user" value={g.daily_limit}
                  onSave={(v) => { patchLocal(g.game_key, { daily_limit: v }); save({ game_key: g.game_key, daily_limit: v }, g.game_key); }} />
                <NumField label="Free plays / day" value={g.free_plays}
                  onSave={(v) => { patchLocal(g.game_key, { free_plays: v }); save({ game_key: g.game_key, free_plays: v }, g.game_key); }} />
                <NumField label="Max payout cap" value={g.max_payout}
                  onSave={(v) => { patchLocal(g.game_key, { max_payout: v }); save({ game_key: g.game_key, max_payout: v }, g.game_key); }} />
              </div>
            </section>
          );
        })}

        <section className="rounded-2xl border border-[#2a2a2a] bg-[#141414] p-5">
          <h2 className="font-black text-white">Recent Sessions</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-gray-500 uppercase">
                <tr>
                  <th className="py-2 pr-3">Game</th><th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Entry</th><th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Multiplier</th><th className="py-2 pr-3">Payout</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="text-gray-300">
                {recent.map((s) => (
                  <tr key={s.id} className="border-t border-[#222]">
                    <td className="py-2 pr-3 font-bold">{GAME_META[s.game_key as GameKey]?.name ?? s.game_key}</td>
                    <td className="py-2 pr-3 font-mono">{s.user_id.slice(0, 8)}…</td>
                    <td className="py-2 pr-3">{s.charged_coins}{s.free_play ? " (free)" : ""}</td>
                    <td className="py-2 pr-3 capitalize">{s.status.replace("_", " ")}</td>
                    <td className="py-2 pr-3">{Number(s.current_multiplier).toFixed(2)}x</td>
                    <td className="py-2 pr-3 font-bold text-emerald-300">{s.payout_coins}</td>
                    <td className="py-2">{new Date(s.created_at).toLocaleString()}</td>
                  </tr>
                ))}
                {recent.length === 0 && (
                  <tr><td colSpan={7} className="py-4 text-center text-gray-500">Abhi koi session nahi</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-[#23856C]" : "bg-[#333]"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-bold tracking-wide text-gray-500 uppercase">{label}</span>
      {children}
    </label>
  );
}

function NumField({ label, value, onSave }: { label: string; value: number; onSave: (v: number) => void }) {
  return (
    <Field label={label}>
      <input type="number" min={0} defaultValue={value}
        onBlur={(e) => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= 0 && v !== value) onSave(v); }}
        className="w-full rounded-xl border border-[#333] bg-[#0d0d0d] px-3 py-2 text-sm text-white" />
    </Field>
  );
}
