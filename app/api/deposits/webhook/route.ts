import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createHmac, timingSafeEqual } from "crypto";
import { COINS_PER_USDT } from "@/lib/economy";
import { getSettings } from "@/lib/settings";

// Verify NOWPayments IPN signature
// Docs: sort payload keys alphabetically, JSON.stringify, HMAC-SHA512 with IPN_SECRET
function verifyNowPaymentsSignature(
  rawBody:   string,
  signature: string,
  secret:    string
): boolean {
  try {
    const payload = JSON.parse(rawBody);

    // Sort keys alphabetically and rebuild object
    const sorted = Object.keys(payload)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = payload[key];
        return acc;
      }, {});

    const hmac = createHmac("sha512", secret)
      .update(JSON.stringify(sorted))
      .digest("hex");

    const a = Buffer.from(hmac);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();

  // Get IPN signature from header
  const signature = req.headers.get("x-nowpayments-sig") ?? "";
  const ipnSecret = process.env.NOWPAYMENTS_IPN_SECRET ?? "";

  // SECURITY: fail closed. Without the IPN secret anyone could forge a
  // "finished" webhook for their own deposit and mint playable Coins.
  if (!ipnSecret) {
    console.error("[deposits/webhook] NOWPAYMENTS_IPN_SECRET not configured — rejecting");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }
  if (!verifyNowPaymentsSignature(rawBody, signature, ipnSecret)) {
    console.warn("[deposits/webhook] Invalid IPN signature — rejecting request");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const paymentId   = String(event.payment_id ?? "");
  const orderId     = String(event.order_id   ?? "");
  const nowStatus   = String(event.payment_status ?? "");
  const payAmount   = Number(event.actually_paid ?? event.pay_amount ?? 0);

  if (!paymentId || !nowStatus) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const supabase = createAdminClient();

  // Find deposit by payment_id or order_id
  let deposit: Record<string, unknown> | null = null;

  const { data: byPaymentId } = await supabase
    .from("deposits")
    .select("id, user_id, coin_amount, usdt_amount, status, credited_at, payment_id")
    .eq("payment_id", paymentId)
    .maybeSingle();

  if (byPaymentId) {
    deposit = byPaymentId;
  } else if (orderId) {
    const { data: byOrderId } = await supabase
      .from("deposits")
      .select("id, user_id, coin_amount, usdt_amount, status, credited_at, payment_id")
      .eq("id", orderId)
      .maybeSingle();
    if (byOrderId) {
      deposit = byOrderId;
      // Save payment_id if not set
      if (!byOrderId.payment_id) {
        await supabase
          .from("deposits")
          .update({ payment_id: paymentId })
          .eq("id", orderId);
      }
    }
  }

  if (!deposit) {
    console.warn("[deposits/webhook] Deposit not found for payment_id:", paymentId);
    return NextResponse.json({ error: "Deposit not found" }, { status: 404 });
  }

  // Always update nowpayments_status
  await supabase
    .from("deposits")
    .update({ nowpayments_status: nowStatus })
    .eq("id", deposit.id as string);

  // Only process "finished" status — idempotency: check credited_at
  if (nowStatus !== "finished") {
    // For failed/expired, also update main status
    if (nowStatus === "failed" || nowStatus === "expired") {
      await supabase
        .from("deposits")
        .update({ status: "failed" })
        .eq("id", deposit.id as string);
    }
    return NextResponse.json({ success: true, message: "Status updated" });
  }

  // Already credited: still fall through so the idempotent referral
  // settlement gets its retry (previously it was permanently lost if the
  // first attempt failed after the deposit credit succeeded).
  const alreadyCredited = Boolean(deposit.credited_at);

  const userId     = deposit.user_id as string;
  // `coin_amount` is stored on each payment so old orders remain stable. The
  // fallback is only for legacy rows and uses the new 200 Coins = $1 rate.
  const coinAmount = (deposit.coin_amount as number) ?? Math.round((deposit.usdt_amount as number) * COINS_PER_USDT);
  const depositId  = deposit.id as string;

  // Credit coins atomically via DB function
  // Paid amount must cover the order price (small tolerance for provider fees/rounding).
  const expectedUsdt = Number(deposit.usdt_amount ?? 0);
  if (!alreadyCredited && expectedUsdt > 0 && payAmount > 0 && payAmount < expectedUsdt * 0.98) {
    console.warn("[deposits/webhook] Underpaid deposit", deposit.id, payAmount, expectedUsdt);
    return NextResponse.json({ error: "Underpaid" }, { status: 400 });
  }

  const { data: credited, error: creditErr } = alreadyCredited
    ? { data: false, error: null }
    : await supabase.rpc(
    "credit_playable_coins_for_deposit",
    {
      p_deposit_id:  depositId,
      p_user_id:     userId,
      p_coin_amount: coinAmount,
      p_payment_id:  paymentId,
    }
  );

  if (creditErr) {
    console.error("[deposits/webhook] credit_coins_for_deposit error:", creditErr);
    return NextResponse.json({ error: "Credit failed" }, { status: 500 });
  }

  if (!credited) {
    console.log("[deposits/webhook] Already credited (race condition guard):", depositId);
  } else {
    console.log(`[deposits/webhook] Credited ${coinAmount} playable Coins to user ${userId} for deposit ${depositId}`);
  }

  // Referral rewards are also playable Coins. Run this on every finished
  // webhook: the RPC locks the pending referral row and returns 0 on retries,
  // so a webhook that arrived while the deposit was already being credited can
  // still settle the one-time referral without creating a duplicate reward.
  try {
    const settings = await getSettings(supabase);
    const { data: referralCoins, error: referralError } = await supabase.rpc(
      "settle_referral_playable_coins",
      {
        p_referee_id: userId,
        p_deposit_coin_amount: coinAmount,
        p_commission_pct: settings.referral_commission_pct,
      },
    );
    if (referralError) {
      console.error("[deposits/webhook] playable referral reward failed:", referralError);
    } else if (Number(referralCoins) > 0) {
      console.log(`[deposits/webhook] Credited ${referralCoins} playable referral Coins`);
    }
  } catch (referralErr) {
    // The deposit itself is already committed; an absent optional referral
    // function must not turn a paid deposit into a failed payment webhook.
    console.error("[deposits/webhook] referral reward exception:", referralErr);
  }

  return NextResponse.json({ success: true, message: "Coins credited" });
}
