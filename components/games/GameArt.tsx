"use client";

/**
 * Hand-made inline SVG artwork for the five games — no external assets,
 * no emoji-only UI. Each icon is a small scene with its own gradient.
 */
import type { GameKey } from "@/lib/games";

export function GameArt({ game, size = 84 }: { game: GameKey; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 120 120",
    fill: "none",
    "aria-hidden": true as const,
  };
  switch (game) {
    case "loot_mines":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id="gm-box" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fbbf24" /><stop offset="1" stopColor="#b45309" />
            </linearGradient>
            <radialGradient id="gm-bomb" cx="0.35" cy="0.3" r="0.9">
              <stop offset="0" stopColor="#64748b" /><stop offset="1" stopColor="#0f172a" />
            </radialGradient>
          </defs>
          <rect x="14" y="52" width="42" height="42" rx="9" fill="url(#gm-box)" />
          <rect x="14" y="52" width="42" height="13" rx="6" fill="#92400e" opacity="0.55" />
          <rect x="30" y="52" width="10" height="42" fill="#fde68a" opacity="0.8" />
          <circle cx="82" cy="76" r="26" fill="url(#gm-bomb)" />
          <circle cx="73" cy="66" r="7" fill="#e2e8f0" opacity="0.55" />
          <rect x="76" y="44" width="13" height="10" rx="3" fill="#475569" transform="rotate(18 82 49)" />
          <path d="M88 42 q10-12 20-8" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
          <path d="M108 26 l3 8 M112 38 l-8 2 M103 30 l7-6" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
          <circle cx="35" cy="36" r="13" fill="#facc15" stroke="#eab308" strokeWidth="3" />
          <text x="35" y="42" textAnchor="middle" fontSize="15" fontWeight="900" fill="#854d0e">L</text>
        </svg>
      );
    case "crash_rocket":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id="gr-body" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f8fafc" /><stop offset="1" stopColor="#94a3b8" />
            </linearGradient>
            <linearGradient id="gr-flame" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fde68a" /><stop offset="0.55" stopColor="#f97316" /><stop offset="1" stopColor="#dc2626" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M18 102 Q44 88 58 62 T104 16" stroke="#38bdf8" strokeWidth="4" strokeDasharray="2 9" strokeLinecap="round" opacity="0.8" />
          <g transform="rotate(38 70 52)">
            <path d="M70 8 C86 26 88 48 82 68 L58 68 C52 48 54 26 70 8Z" fill="url(#gr-body)" />
            <circle cx="70" cy="38" r="10" fill="#0ea5e9" stroke="#0369a1" strokeWidth="3" />
            <path d="M58 58 L40 82 L58 76Z" fill="#e11d48" />
            <path d="M82 58 L100 82 L82 76Z" fill="#e11d48" />
            <path d="M62 70 Q70 104 78 70 Q70 78 62 70Z" fill="url(#gr-flame)" />
          </g>
          <circle cx="22" cy="30" r="3" fill="#fde68a" /><circle cx="100" cy="86" r="3" fill="#bae6fd" />
          <circle cx="34" cy="14" r="2.4" fill="#fff" />
        </svg>
      );
    case "balloon":
      return (
        <svg {...common}>
          <defs>
            <radialGradient id="gb-balloon" cx="0.35" cy="0.28" r="0.95">
              <stop offset="0" stopColor="#fda4af" /><stop offset="0.55" stopColor="#f43f5e" /><stop offset="1" stopColor="#9f1239" />
            </radialGradient>
          </defs>
          <ellipse cx="60" cy="46" rx="34" ry="40" fill="url(#gb-balloon)" />
          <ellipse cx="46" cy="30" rx="10" ry="16" fill="#fff" opacity="0.35" transform="rotate(-18 46 30)" />
          <path d="M54 84 h12 l-6 9z" fill="#be123c" />
          <path d="M60 93 q-10 10 2 16" stroke="#fda4af" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="24" cy="86" r="11" fill="#facc15" stroke="#eab308" strokeWidth="3" />
          <text x="24" y="91" textAnchor="middle" fontSize="12" fontWeight="900" fill="#854d0e">L</text>
          <circle cx="98" cy="70" r="8" fill="#facc15" stroke="#eab308" strokeWidth="2.5" />
          <path d="M16 34 l4 8 M104 26 l-3 8 M96 44 h9" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case "anda_phodo":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id="ga-egg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fef9c3" /><stop offset="1" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <path d="M60 12 C82 34 92 56 92 76 a32 30 0 1 1 -64 0 C28 56 38 34 60 12Z" fill="url(#ga-egg)" />
          <path d="M30 62 l14-8 10 10 12-12 10 10 14-8" stroke="#92400e" strokeWidth="4" strokeLinejoin="round" fill="none" />
          <circle cx="60" cy="82" r="15" fill="#fff7ed" />
          <circle cx="54" cy="79" r="3" fill="#1f2937" /><circle cx="66" cy="79" r="3" fill="#1f2937" />
          <path d="M55 88 l5 5 5-5z" fill="#f97316" />
          <path d="M18 24 l3 7 M102 20 l-3 7 M96 38 h8" stroke="#34d399" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case "tower_climb":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id="gt-tower" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#7c3aed" /><stop offset="1" stopColor="#4c1d95" />
            </linearGradient>
          </defs>
          <path d="M38 112 L44 34 h32 l6 78z" fill="url(#gt-tower)" />
          <path d="M40 36 L60 10 L80 36z" fill="#312e81" />
          <rect x="57" y="0" width="3" height="14" fill="#c4b5fd" />
          <path d="M60 1 l16 5 -16 5z" fill="#f43f5e" />
          {[46, 66, 86].map((y) => (
            <g key={y}>
              <rect x="48" y={y} width="9" height="14" rx="4" fill="#fde68a" />
              <rect x="63" y={y} width="9" height="14" rx="4" fill="#a78bfa" opacity="0.65" />
            </g>
          ))}
          <path d="M52 112 v-14 a8 8 0 0 1 16 0 v14z" fill="#f59e0b" />
          <circle cx="24" cy="96" r="11" fill="#facc15" stroke="#eab308" strokeWidth="3" />
          <text x="24" y="101" textAnchor="middle" fontSize="12" fontWeight="900" fill="#854d0e">L</text>
          <circle cx="100" cy="52" r="3" fill="#fde68a" /><circle cx="16" cy="40" r="2.6" fill="#fff" />
        </svg>
      );
  }
}

export function CoinArt({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <defs>
        <radialGradient id="coin-g" cx="0.35" cy="0.3" r="0.95">
          <stop offset="0" stopColor="#fef08a" /><stop offset="0.6" stopColor="#facc15" /><stop offset="1" stopColor="#d97706" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="21" fill="url(#coin-g)" stroke="#b45309" strokeWidth="2.5" />
      <circle cx="24" cy="24" r="15.5" fill="none" stroke="#fff7cc" strokeWidth="2" opacity="0.8" />
      <text x="24" y="31" textAnchor="middle" fontSize="19" fontWeight="900" fill="#854d0e">L</text>
    </svg>
  );
}

export function BackArrow({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M15 4 L7 12 L15 20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
