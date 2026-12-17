import { NextRequest } from "next/server";
import { jwtVerify, SignJWT } from "jose";

// ─── User Auth ───────────────────────────────────────────────────────────────

interface AuthResult {
  ok: boolean;
  userId?: string;
  error?: string;
}

const getUserJwtSecret = () =>
  new TextEncoder().encode(
    process.env.JWT_SECRET ?? process.env.TELEGRAM_BOT_TOKEN ?? "ludzo_dev_secret_min_32_chars_long"
  );

/** Signed session token issued after Telegram initData validation. */
export async function generateUserToken(userId: string): Promise<string> {
  return new SignJWT({ userId, type: "user" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getUserJwtSecret());
}

export async function requireAuth(req: NextRequest): Promise<AuthResult> {
  // SECURITY FIX: previously any caller could impersonate any user simply by
  // sending their UUID in x-user-id / Bearer. Now a signed token issued at
  // Telegram login is required; x-user-id is only a consistency hint.
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, error: "Unauthorized" };
  }
  try {
    const { payload } = await jwtVerify(authHeader.slice(7).trim(), getUserJwtSecret());
    const userId = payload.userId as string | undefined;
    if (!userId || payload.type !== "user") return { ok: false, error: "Unauthorized" };
    const hinted = req.headers.get("x-user-id")?.trim();
    if (hinted && hinted !== userId) return { ok: false, error: "Unauthorized" };
    return { ok: true, userId };
  } catch {
    return { ok: false, error: "Unauthorized" };
  }
}

// ─── Admin Auth ───────────────────────────────────────────────────────────────

interface AdminAuthResult {
  ok: boolean;
  adminId?: string;
  username?: string;
  role?: string;
  error?: string;
}

const getJwtSecret = () =>
  new TextEncoder().encode(process.env.JWT_SECRET ?? "ludzo_dev_secret_min_32_chars_long");

export async function generateAdminToken(
  payload: { adminId: string; username?: string; role: string }
): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getJwtSecret());
}

export async function requireAdminAuth(req: NextRequest): Promise<AdminAuthResult> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, error: "No admin token provided" };
  }

  const token = authHeader.slice(7).trim();
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const adminId = payload.adminId as string;
    let role = payload.role as string;
    const username = payload.username as string | undefined;

    // Liveness check — moderator ko admin panel se deactivate karte hi uska
    // 24h token turant mar jaye. DB lookup fail ho (table missing etc.) to
    // JWT claim pe fallback, taaki purana setup kabhi lock-out na ho.
    try {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const { data: row } = await createAdminClient()
        .from("admin_users")
        .select("role, is_active, username")
        .eq("id", adminId)
        .maybeSingle();
      if (row) {
        if (row.is_active === false) {
          return { ok: false, error: "This account has been deactivated" };
        }
        // DB wali role authoritative hai (token 24h purana ho sakta hai)
        role = (row.role as string) ?? role;
      }
    } catch {
      /* DB check best-effort */
    }

    return { ok: true, adminId, username, role };
  } catch {
    return { ok: false, error: "Invalid or expired admin token" };
  }
}
