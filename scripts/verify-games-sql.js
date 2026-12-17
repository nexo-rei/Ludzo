/**
 * LUDZO — sql/12_single_player_games.sql verification (PGlite, in-process PG).
 *   npx -y -p @electric-sql/pglite@0.2.17 node scripts/verify-games-sql.js
 * Checks: tables+seed, start debits playable only, free play, step/cashout
 * exactly-once, duplicate idempotency, daily limit, disabled/maintenance
 * gating, expiry auto-cashout, negative-credit guard, debit_coins.
 */
const fs = require("fs");
const path = require("path");

let PGlite;
try {
  const lookupPaths = [process.cwd(), __dirname];
  const npxRoot = process.env.HOME ? path.join(process.env.HOME, ".npm", "_npx") : "";
  if (npxRoot && fs.existsSync(npxRoot)) {
    for (const entry of fs.readdirSync(npxRoot)) lookupPaths.push(path.join(npxRoot, entry, "node_modules"));
  }
  let resolved;
  for (const p of lookupPaths) {
    try { resolved = require.resolve("@electric-sql/pglite", { paths: [p] }); break; } catch {}
  }
  if (!resolved) throw new Error("module not found");
  ({ PGlite } = require(resolved));
} catch {
  console.error("PGlite not found. Run:\n  npx -y -p @electric-sql/pglite@0.2.17 node scripts/verify-games-sql.js");
  process.exit(2);
}

const REPO = path.resolve(__dirname, "..");
const MIGRATION = fs.readFileSync(`${REPO}/sql/12_single_player_games.sql`, "utf8");

let passed = 0;
function check(name, cond) {
  if (!cond) { console.error(`FAIL: ${name}`); process.exit(1); }
  passed++; console.log(`ok - ${name}`);
}

(async () => {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE public.settings (key text PRIMARY KEY, value text);
    CREATE TABLE public.wallets (
      user_id uuid PRIMARY KEY, coin_balance integer DEFAULT 0,
      usdt_balance numeric DEFAULT 0, won_coins_balance integer DEFAULT 0,
      updated_at timestamptz DEFAULT now());
    CREATE TABLE public.transactions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, type text,
      currency text, amount numeric, status text, reference_id text,
      description text, created_at timestamptz DEFAULT now());
  `);
  await db.exec(MIGRATION);
  await db.exec(MIGRATION); // idempotent re-run
  check("migration runs twice (idempotent)", true);

  const user = "11111111-1111-1111-1111-111111111111";
  await db.query("INSERT INTO public.wallets VALUES ($1, 500, 0, 2000)", [user]);

  const games = await db.query("SELECT count(*)::int AS c FROM public.game_settings");
  check("5 games seeded", games.rows[0].c === 5);

  // Start mines: first play free (stake capped 10, charged 0)
  let r = await db.query(
    "SELECT public.game_start_session($1,'loot_mines',100,'{\"bomb\":4}'::jsonb,'k1') AS s", [user]);
  let s = r.rows[0].s;
  check("free play charged 0, stake capped 10", s.free_play === true && s.charged_coins === 0 && s.entry_coins === 10);
  let w = await db.query("SELECT coin_balance, won_coins_balance FROM public.wallets WHERE user_id=$1", [user]);
  check("balance untouched on free play, won coins untouched", w.rows[0].coin_balance === 500 && w.rows[0].won_coins_balance === 2000);

  // Duplicate idempotency key returns same session
  r = await db.query(
    "SELECT public.game_start_session($1,'loot_mines',100,'{\"bomb\":1}'::jsonb,'k1') AS s", [user]);
  check("idempotent start returns duplicate", r.rows[0].s.duplicate === true && r.rows[0].s.id === s.id);

  // Step safe box then cash out: 10 * 1.03 = 10
  r = await db.query(
    "SELECT public.game_apply_step($1,$2,0,1,1.03,'{\"opened\":[0]}'::jsonb,'active',0) AS s", [s.id, user]);
  check("step applied", r.rows[0].s.step === 1);
  r = await db.query(
    "SELECT public.game_apply_step($1,$2,0,1,1.03,'{\"opened\":[1]}'::jsonb,'active',0) AS s", [s.id, user]);
  check("stale step rejected", r.rows[0].s.stale_step === true);
  r = await db.query("SELECT public.game_settle_session($1,$2,'cashout',NULL) AS s", [s.id, user]);
  check("cashout payout 10", r.rows[0].s.payout_coins === 10 && r.rows[0].s.status === "cashed_out");
  r = await db.query("SELECT public.game_settle_session($1,$2,'cashout',NULL) AS s", [s.id, user]);
  check("second cashout is duplicate (no double credit)", r.rows[0].s.duplicate === true);
  w = await db.query("SELECT coin_balance FROM public.wallets WHERE user_id=$1", [user]);
  check("playable balance 510 after payout", w.rows[0].coin_balance === 510);

  // Paid entry debits exactly once; bomb loses
  r = await db.query(
    "SELECT public.game_start_session($1,'loot_mines',50,'{\"bomb\":2}'::jsonb,'k2') AS s", [user]);
  s = r.rows[0].s;
  w = await db.query("SELECT coin_balance FROM public.wallets WHERE user_id=$1", [user]);
  check("paid entry debited 50", s.charged_coins === 50 && w.rows[0].coin_balance === 460);
  r = await db.query(
    "SELECT public.game_apply_step($1,$2,0,1,0,'{\"opened\":[2],\"bomb\":2}'::jsonb,'lost',0) AS s", [s.id, user]);
  check("bomb = lost, payout 0", r.rows[0].s.status === "lost" && r.rows[0].s.payout_coins === 0);

  // Insufficient balance + invalid entry + disabled + maintenance
  await db.query("UPDATE public.wallets SET coin_balance = 5 WHERE user_id=$1", [user]);
  await db.query("UPDATE public.game_settings SET free_plays = 0 WHERE game_key = 'crash_rocket'");
  let err = "";
  try { await db.query("SELECT public.game_start_session($1,'crash_rocket',100,'{}'::jsonb,'k3')", [user]); }
  catch (e) { err = e.message; }
  check("insufficient balance rejected", err.includes("insufficient_balance"));
  await db.query("UPDATE public.wallets SET coin_balance = 500 WHERE user_id=$1", [user]);
  err = "";
  try { await db.query("SELECT public.game_start_session($1,'tower_climb',100,'{}'::jsonb,'k4')", [user]); }
  catch (e) { err = e.message; }
  check("tower entry 100 invalid (max tier 50)", err.includes("invalid_entry"));

  await db.query("UPDATE public.game_settings SET enabled=false WHERE game_key='balloon'");
  err = "";
  try { await db.query("SELECT public.game_start_session($1,'balloon',10,'{}'::jsonb,'k5')", [user]); }
  catch (e) { err = e.message; }
  check("disabled game rejected", err.includes("game_disabled"));

  await db.query("UPDATE public.settings SET value='true' WHERE key='games_maintenance_mode'");
  err = "";
  try { await db.query("SELECT public.game_start_session($1,'crash_rocket',10,'{}'::jsonb,'k6')", [user]); }
  catch (e) { err = e.message; }
  check("global maintenance rejected", err.includes("games_maintenance"));
  await db.query("UPDATE public.settings SET value='false' WHERE key='games_maintenance_mode'");

  // Anda daily limit = 3
  for (let i = 0; i < 3; i++) {
    r = await db.query(
      "SELECT public.game_start_session($1,'anda_phodo',0,'{\"eggs\":[\"common\",\"rare\",\"epic\"]}'::jsonb,$2) AS s",
      [user, `anda-${i}`]);
    await db.query(
      "SELECT public.game_apply_step($1,$2,0,1,0,'{\"picked\":0,\"rarity\":\"common\"}'::jsonb,'cashed_out',5)",
      [r.rows[0].s.id, user]);
  }
  err = "";
  try { await db.query("SELECT public.game_start_session($1,'anda_phodo',0,'{}'::jsonb,'anda-4')", [user]); }
  catch (e) { err = e.message; }
  check("anda daily limit enforced", err.includes("daily_limit_reached"));

  // Expiry auto-cashout for step game
  r = await db.query(
    "SELECT public.game_start_session($1,'tower_climb',10,'{\"traps\":[0,0,0,0,0,0,0,0,0,0]}'::jsonb,'k7') AS s", [user]);
  s = r.rows[0].s;
  await db.query(
    "SELECT public.game_apply_step($1,$2,0,1,1.38,'{\"path\":[1]}'::jsonb,'active',0)", [s.id, user]);
  await db.query("UPDATE public.game_sessions SET expires_at = now() - interval '1 minute' WHERE id=$1", [s.id]);
  const before = (await db.query("SELECT coin_balance FROM public.wallets WHERE user_id=$1", [user])).rows[0].coin_balance;
  await db.query("SELECT public.game_expire_sessions($1)", [user]);
  const after = (await db.query("SELECT coin_balance FROM public.wallets WHERE user_id=$1", [user])).rows[0].coin_balance;
  check("expired tower auto-cashout 10*1.38=13", after - before === 13);

  // Coin hardening
  err = "";
  try { await db.query("SELECT public.credit_coins($1,-50,'hack')", [user]); } catch (e) { err = e.message; }
  check("negative credit_coins rejected", err.includes("invalid"));
  err = "";
  try { await db.query("SELECT public.debit_coins($1,999999,'admin_adjustment')", [user]); } catch (e) { err = e.message; }
  check("debit_coins insufficient rejected", err.includes("insufficient"));

  const tx = await db.query(
    "SELECT count(*)::int AS c FROM public.transactions WHERE type IN ('game_stake','game_payout')");
  check("game ledger entries written", tx.rows[0].c >= 5);
  w = await db.query("SELECT won_coins_balance FROM public.wallets WHERE user_id=$1", [user]);
  check("won_coins_balance never touched by games", w.rows[0].won_coins_balance === 2000);

  console.log(`\nAll ${passed} checks passed.`);
})().catch((e) => { console.error(e); process.exit(1); });
