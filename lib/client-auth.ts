"use client";

/**
 * Headers for authenticated user API calls. The signed token is issued by
 * /api/auth/telegram after Telegram initData validation; the server no
 * longer trusts a bare x-user-id header (that allowed impersonating any
 * user by guessing/leaking their UUID).
 */
export function authHeaders(userId?: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  if (userId) headers["x-user-id"] = userId;
  try {
    const token = localStorage.getItem("ludzo_token");
    if (token) headers["Authorization"] = `Bearer ${token}`;
  } catch {
    /* SSR / storage unavailable */
  }
  return headers;
}

export function storeUserToken(token: string | null | undefined) {
  try {
    if (token) localStorage.setItem("ludzo_token", token);
    else localStorage.removeItem("ludzo_token");
  } catch {
    /* ignore */
  }
}
