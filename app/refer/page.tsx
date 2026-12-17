"use client";
import { authHeaders } from "@/lib/client-auth";

import { useEffect, useState, useCallback } from "react";
import { motion } from "framer-motion";
import { CopyIcon, ShareIcon } from "@/components/ui/DuotoneIcons";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/layout/PageHeader";
import Badge from "@/components/ui/Badge";
import EmptyState from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { showToast } from "@/components/ui/Toast";
import { useApp } from "@/hooks/useApp";
import { formatCoins, initials } from "@/lib/utils";
import Button from "@/components/ui/Button";

interface ReferralStats {
  total_referrals: number;
  total_commission: number;
  pending_commission: number;
  total_commission_coins?: number;
  pending_commission_coins?: number;
  referral_link: string;
}

interface ReferralHistory {
  id: string;
  name: string;
  username?: string;
  commission_amount: number;
  commission_coins?: number;
  commission_status: string;
  joined_at: string;
}

export default function ReferPage() {
  const { userId, t } = useApp();
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [history, setHistory] = useState<ReferralHistory[]>([]);
  const [loading, setLoading] = useState(true);

  const HOW_IT_WORKS = [
    { color: "#23856C", bg: "rgba(35,133,108,0.12)", icon: <path d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />, text: t("refer_step_1") },
    { color: "#3B82F6", bg: "rgba(59,130,246,0.12)", icon: <><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /><circle cx="12" cy="7" r="4" /></>, text: t("refer_step_2") },
    { color: "#10B981", bg: "rgba(16,185,129,0.12)", icon: <><rect x="2" y="5" width="20" height="14" rx="2" fill="none" /><path d="M2 10h20" /></>, text: t("refer_step_3") },
    { color: "#F59E0B", bg: "rgba(245,158,11,0.12)", icon: <><circle cx="12" cy="12" r="10" /><path d="M12 6v12M8 9h8M9 12h6" /></>, text: t("refer_step_4") },
  ];

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const [statsRes, histRes] = await Promise.all([
        fetch("/api/referrals", { headers: { ...authHeaders(userId) } }),
        fetch("/api/referrals/history", { headers: { ...authHeaders(userId) } }),
      ]);
      const [statsData, histData] = await Promise.all([statsRes.json(), histRes.json()]);
      if (statsData.success) setStats(statsData.data);
      if (histData.success) setHistory(histData.data.items ?? []);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  const handleCopy = () => {
    if (stats?.referral_link) {
      navigator.clipboard.writeText(stats.referral_link);
      showToast(t("copied"), "success");
    }
  };

  const handleShare = () => {
    if (!stats?.referral_link) return;
    const text = `Join LUDZO and earn rewards! Use my referral link: ${stats.referral_link}`;
    const tg = (window as Window & { Telegram?: { WebApp?: { openTelegramLink?: (url: string) => void } } }).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(stats.referral_link)}&text=${encodeURIComponent("Join LUDZO and start earning!")}`;
      tg.openTelegramLink(shareUrl);
    } else {
      navigator.clipboard.writeText(text);
      showToast(t("copied"), "info");
    }
  };

  return (
    <AppShell>
      <PageHeader title={t("refer_title")} />
      <div className="px-4 py-4 space-y-4 pb-6">
        {loading ? (
          <><SkeletonCard /><SkeletonCard /></>
        ) : (
          <>
            {/* Stats grid */}
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-3 gap-2">
              {[
                {
                  label: t("referrals_stat"), value: stats?.total_referrals ?? 0,
                  color: "#63D9B4", bg: "rgba(99,217,180,0.12)",
                  icon: <><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" strokeLinecap="round" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" strokeLinecap="round" /></>,
                },
                {
                  label: t("total_stat"), value: `${formatCoins(Number(stats?.total_commission_coins ?? stats?.total_commission ?? 0))} Coins`,
                  color: "#10B981", bg: "rgba(16,185,129,0.12)",
                  icon: <><circle cx="12" cy="12" r="10" /><path d="M12 6v12M8 9h8M9 12h6" strokeLinecap="round" /></>,
                },
                {
                  label: t("pending_stat"), value: `${formatCoins(Number(stats?.pending_commission_coins ?? stats?.pending_commission ?? 0))} Coins`,
                  color: "#F59E0B", bg: "rgba(245,158,11,0.12)",
                  icon: <><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" strokeLinecap="round" /></>,
                },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl p-3 text-center"
                  style={{ background: s.bg, border: `1px solid ${s.color}30` }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={s.color} strokeWidth="1.5" className="mx-auto mb-1">{s.icon}</svg>
                  <div className="font-numeric text-base font-bold text-[var(--text-primary)]">{s.value}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{s.label}</div>
                </div>
              ))}
            </motion.div>

            {/* Referral link card */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="rounded-2xl p-4"
              style={{ background: "var(--card-bg)", border: "1px solid rgba(35,133,108,0.15)" }}
            >
              <div className="flex items-center gap-2 mb-3">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center"
                  style={{ background: "rgba(35,133,108,0.12)", border: "1px solid rgba(35,133,108,0.2)" }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#63D9B4" strokeWidth="1.5">
                    <path d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                  </svg>
                </div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">{t("your_referral_link")}</h3>
              </div>
              <div className="flex items-center gap-2 rounded-xl px-3 py-2.5 mb-3"
                style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
                <span className="flex-1 text-xs text-[var(--text-muted)] truncate font-mono">
                  {stats?.referral_link ?? t("loading")}
                </span>
              </div>
              <div className="flex gap-2">
                <Button variant="primary" size="sm" className="flex-1 gap-1.5" onClick={handleCopy}>
                  <CopyIcon size={13} /> {t("copy_link")}
                </Button>
                <Button variant="secondary" size="sm" className="flex-1 gap-1.5" onClick={handleShare}>
                  <ShareIcon size={13} /> {t("share")}
                </Button>
              </div>
            </motion.div>

            {/* How it works */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="rounded-2xl p-4"
              style={{ background: "var(--card-bg)", border: "1px solid var(--border)" }}
            >
              <h3 className="text-sm font-bold text-[var(--text-primary)] mb-3">{t("how_it_works")}</h3>
              <div className="space-y-2.5">
                {HOW_IT_WORKS.map((step, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                      style={{ background: step.bg, border: `1px solid ${step.color}30` }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={step.color} strokeWidth="1.5">
                        {step.icon}
                      </svg>
                    </div>
                    <span className="text-xs text-[var(--text-secondary)] leading-relaxed">{step.text}</span>
                    <span className="ml-auto text-xs font-bold text-[var(--text-muted)] shrink-0">{i + 1}</span>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* History */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-[var(--text-muted)]">{t("referral_history")}</h2>
                {history.length > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: "rgba(35,133,108,0.15)", color: "#63D9B4" }}>
                    {history.length}
                  </span>
                )}
              </div>
              {history.length === 0 ? (
                <EmptyState title={t("no_referrals_yet")} description={t("no_referrals_desc")} variant="compact" />
              ) : (
                <div className="space-y-2">
                  {history.map((r, i) => (
                    <motion.div
                      key={r.id}
                      initial={{ opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.04 }}
                      className="flex items-center gap-3 p-3 rounded-xl"
                      style={{ background: "var(--card-bg)", border: "1px solid var(--border)" }}
                    >
                      <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-black text-white"
                        style={{ background: "linear-gradient(135deg, #23856C, #63D9B4)" }}>
                        {initials(r.name || "User", 1)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {r.name}{r.username ? ` @${r.username}` : ""}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {formatCoins(Number(r.commission_coins ?? r.commission_amount ?? 0))} Coins commission
                        </div>
                      </div>
                      <Badge variant={r.commission_status === "earned" ? "success" : "warning"} size="sm">
                        {r.commission_status}
                      </Badge>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
