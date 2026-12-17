import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateTelegramInitData } from "@/lib/telegram";
import { generateUserToken } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { isSupportedLanguage, normalizeLanguage } from "@/lib/i18n";
import { trackApiRequest } from "@/lib/usage-tracker";

// ---------------------------------------------------------------------------
// Existing auth handler (POST) — NOT modified
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  // Cloudflare quota counter — in-memory batched, per-request DB write nahi hota
  trackApiRequest("api");
  try {
    const body = await req.json();
    console.log("FULL BODY:", JSON.stringify(body));
    const { initData, referralCode, selectedLanguage } = body as {
      initData?: string;
      referralCode?: string;
      selectedLanguage?: string;
    };
    console.log("BODY REFERRAL CODE:", referralCode);

    if (!initData) {
      return NextResponse.json({ success: false, error: "initData required" }, { status: 400 });
    }

    // Dev mode bypass
    //redeploy
    let tgUser = null;
    if (initData === "dev_mode" && process.env.NODE_ENV === "development") {
      tgUser = {
        id: 123456789,
        first_name: "Dev",
        last_name: "User",
        username: "devuser",
        language_code: "en",
      };
    } else {
      tgUser = await validateTelegramInitData(initData);
    }

    if (!tgUser) {
  console.log("INIT DATA:", initData);
  console.log("BOT TOKEN EXISTS:", !!process.env.TELEGRAM_BOT_TOKEN);

  return NextResponse.json(
    { success: false, error: "Invalid Telegram auth" },
    { status: 401 }
  );
}
    console.log("SUPABASE URL:", !!process.env.NEXT_PUBLIC_SUPABASE_URL);
    console.log("SERVICE KEY:", !!process.env.SUPABASE_SERVICE_ROLE_KEY);
    console.log("BOT TOKEN:", !!process.env.TELEGRAM_BOT_TOKEN);

    const supabase = createAdminClient();

    console.log("SUPABASE URL:", !!process.env.NEXT_PUBLIC_SUPABASE_URL);
    console.log("SERVICE KEY:", !!process.env.SUPABASE_SERVICE_ROLE_KEY);
    console.log("BOT TOKEN:", !!process.env.TELEGRAM_BOT_TOKEN);

    console.log("STEP 1 - CLIENT CREATED");

    const settings = await getSettings(supabase);
    console.log("STEP 2 - SETTINGS LOADED");
  
    const telegramId = String(tgUser.id);
    const preferredLanguage = isSupportedLanguage(selectedLanguage)
      ? selectedLanguage
      : normalizeLanguage(tgUser.language_code);
    console.log("STEP 3 - TELEGRAM ID:", telegramId);
    console.log("PREFERRED LANGUAGE:", preferredLanguage);

    // Upsert user
    //redeploy
    const { data: user, error: userError } = await supabase
      .from("users")
      .upsert(
        {
          telegram_id: telegramId,
          first_name: tgUser.first_name ?? "",
          last_name: tgUser.last_name ?? null,
          username: tgUser.username ?? null,
          language_code: tgUser.language_code ?? "en",
          photo_url: tgUser.photo_url ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "telegram_id", ignoreDuplicates: false }
      )
      .select("*")
      .maybeSingle();

      console.log("USER DATA:", user);
      console.log("USER ERROR:", JSON.stringify(userError));

    if (userError) {
    throw new Error(JSON.stringify(userError));
    }

    // Check if this is a new user (wallet doesn't exist yet)
    const { data: wallet } = await supabase
      .from("wallets")
      .select("id, coin_balance, usdt_balance, won_coins_balance")
      .eq("user_id", user.id)
      .maybeSingle();

    const isNewUser = !wallet;

    if (isNewUser) {
      // Create wallet + welcome bonus
      await supabase.rpc("credit_coins", {
        p_user_id: user.id,
        p_amount: settings.welcome_bonus_coins,
        p_reason: "welcome_bonus",
      });

      // Create default streak
      await supabase.from("daily_streaks").insert({
        user_id: user.id,
        current_day: 1,
        total_claimed: 0,
      });

      // Create default preferences
      await supabase.from("user_preferences").insert({
        user_id: user.id,
        theme: "dark",
        language: preferredLanguage,
      });

    console.log("REFERRAL CODE:", referralCode);
    console.log("IS NEW USER:", isNewUser);
    console.log("TELEGRAM ID:", telegramId);
      
      // Handle referral
if (referralCode && referralCode !== telegramId) {
  console.log("REFERRAL CODE:", referralCode);

  const { data: referrer } = await supabase
    .from("users")
    .select("id")
    .eq("telegram_id", referralCode)
    .maybeSingle();

  console.log("REFERRER:", referrer);

  if (referrer) {
    const { error: referralError } = await supabase
      .from("referrals")
      .insert({
        referrer_id: referrer.id,
        referee_id: user.id,
        commission_status: "pending",
      });

    console.log("REFERRAL ERROR:", referralError);
  }
}
}

    // If the account already existed, still honour the language selected on
    // this device. This matters when a returning Telegram user opens LUDZO on
    // a fresh browser/WebView and sees the first-run language screen again.
    if (!isNewUser && isSupportedLanguage(selectedLanguage)) {
      const { error: preferenceError } = await supabase
        .from("user_preferences")
        .upsert(
          { user_id: user.id, language: preferredLanguage, updated_at: new Date().toISOString() },
          { onConflict: "user_id" },
        );
      if (preferenceError) console.error("LANGUAGE PREFERENCE ERROR:", preferenceError);
    }

    // Fetch fresh wallet
    const { data: freshWallet } = await supabase
      .from("wallets")
      .select("coin_balance, usdt_balance, won_coins_balance")
      .eq("user_id", user.id)
      .maybeSingle();

    // Fetch preferences
    const { data: prefs } = await supabase
      .from("user_preferences")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    return NextResponse.json({
      success: true,
      data: {
        user,
        wallet: freshWallet ?? { coin_balance: 0, usdt_balance: 0 },
        prefs,
        is_new_user: isNewUser,
        token: await generateUserToken(user.id),
        welcome_bonus: isNewUser ? settings.welcome_bonus_coins : 0,
      },
    });
  } catch (err) {
  console.error("AUTH ERROR FULL:", err);

  return NextResponse.json(
    {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : JSON.stringify(err),
      stack:
        err instanceof Error
          ? err.stack
          : null,
    },
    { status: 500 }
  );
}
}
