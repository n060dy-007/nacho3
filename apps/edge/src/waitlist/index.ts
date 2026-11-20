/**
 * Waitlist routes and the daily cron.
 *
 *   POST /api/waitlist     join (Turnstile + rate limit), always the same response
 *   GET  /confirm?t=       page with a Confirm button; POST /confirm changes state
 *   GET  /unsubscribe?t=   page with Unsubscribe / Delete buttons; POST does it
 *                          (also handles RFC 8058 one-click POSTs from mail clients)
 *   POST /__gate/beta      redeem a single-use invite code (see redeemInvite)
 *
 * GET never changes state, because mail link scanners open every link.
 */
import { canSend, confirmationMail, inviteMail, send, type MailEnv } from "./mail";
import { confirmPage, page } from "./pages";
import {
  CONFIRM_TTL_MS,
  CONSENT_VERSION,
  INVITE_TTL_MS,
  PENDING_RETENTION_MS,
  isPlausibleEmail,
  newInviteCode,
  newToken,
  normalizeCode,
  normalizeEmail,
  sha256,
  unsubToken,
  verifyUnsubToken,
} from "./util";

export interface WaitlistEnv extends MailEnv {
  DB: D1Database;
  FLAGS: Flagship;
  RL_SIGNUP: RateLimit;
  RL_REDEEM: RateLimit;
  GATE_SECRET: string;
  TURNSTILE_SECRET: string;
  /** Comma-separated hostnames Turnstile tokens must come from, e.g. "nacho3.org". */
  TURNSTILE_HOSTNAMES: string;
  /** Local dev only: accept Turnstile test-key results, which carry no action. Never set in production. */
  TURNSTILE_ALLOW_TEST_KEY?: string;
}

const RESEND_AFTER_MS = 10 * 60 * 1000;
const JOINED = { ok: true, message: "Check your inbox to confirm your email." };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const clientIp = (request: Request) => request.headers.get("cf-connecting-ip") ?? "unknown";
const origin = (env: WaitlistEnv) => env.SITE_ORIGIN ?? "https://nacho3.org";

export async function handleWaitlist(request: Request, env: WaitlistEnv, ctx: ExecutionContext, url: URL): Promise<Response | null> {
  if (url.pathname === "/api/waitlist") {
    return request.method === "POST" ? join(request, env, ctx) : json({ ok: false }, 405);
  }
  if (url.pathname === "/confirm") return confirm(request, env, url);
  if (url.pathname === "/unsubscribe") return unsubscribe(request, env, url);
  return null;
}

async function verifyTurnstile(token: string, ip: string, env: WaitlistEnv): Promise<boolean> {
  const hostnames = new Set((env.TURNSTILE_HOSTNAMES ?? "").split(",").map((h) => h.trim()).filter(Boolean));
  if (!token || token.length > 2048 || !env.TURNSTILE_SECRET || hostnames.size === 0) return false;
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return false;
    const result = (await r.json()) as { success?: boolean; action?: string; hostname?: string; metadata?: { result_with_testing_key?: boolean } };
    const testKey = env.TURNSTILE_ALLOW_TEST_KEY === "1" && result.metadata?.result_with_testing_key === true;
    return result.success === true && (result.action === "waitlist" || testKey) && hostnames.has(result.hostname ?? "");
  } catch {
    return false;
  }
}

async function join(request: Request, env: WaitlistEnv, ctx: ExecutionContext): Promise<Response> {
  const ip = clientIp(request);
  const { success } = await env.RL_SIGNUP.limit({ key: ip });
  if (!success) return json({ ok: false, message: "Too many attempts. Try again in a minute." }, 429);

  const form = await request.formData().catch(() => null);
  const email = String(form?.get("email") ?? "");
  if (form?.get("consent") !== "yes") return json({ ok: false, message: "Please agree to the privacy terms." }, 400);
  if (!isPlausibleEmail(email)) return json({ ok: false, message: "That doesn't look like an email address." }, 400);
  if (!(await verifyTurnstile(String(form?.get("cf-turnstile-response") ?? ""), ip, env))) {
    return json({ ok: false, message: "Verification failed. Reload the page and try again." }, 403);
  }

  const norm = normalizeEmail(email);
  const now = Date.now();
  const existing = await env.DB.prepare("SELECT id, status, confirm_sent_at FROM waitlist WHERE email_norm = ?")
    .bind(norm)
    .first<{ id: string; status: string; confirm_sent_at: number | null }>();

  let id: string;
  if (!existing) {
    id = crypto.randomUUID();
    const country = (request as Request & { cf?: { country?: string } }).cf?.country ?? null;
    await env.DB.prepare(
      "INSERT INTO waitlist (id, email, email_norm, status, consent_ver, country, created_at) VALUES (?, ?, ?, 'pending', ?, ?, ?)",
    )
      .bind(id, email.trim(), norm, CONSENT_VERSION, country, now)
      .run();
  } else if (existing.status === "unsubscribed") {
    id = existing.id;
    await env.DB.prepare("UPDATE waitlist SET status = 'pending', consent_ver = ?, confirm_sent_at = NULL WHERE id = ?")
      .bind(CONSENT_VERSION, id)
      .run();
  } else if (existing.status === "pending" && (existing.confirm_sent_at ?? 0) < now - RESEND_AFTER_MS) {
    id = existing.id;
  } else {
    return json(JOINED); // already confirmed, invited, or a confirmation was sent recently: same answer
  }

  if (canSend(env)) ctx.waitUntil(sendConfirmation(env, id, email.trim()));
  return json(JOINED);
}

async function sendConfirmation(env: WaitlistEnv, id: string, email: string): Promise<void> {
  const token = newToken();
  const now = Date.now();
  const mail = confirmationMail(origin(env), token, await unsubToken(id, env.GATE_SECRET), env.MAILING_ADDRESS ?? "");
  if (await send(env, email, mail, await unsubToken(id, env.GATE_SECRET), id)) {
    await env.DB.prepare("UPDATE waitlist SET confirm_hash = ?, confirm_exp = ?, confirm_sent_at = ? WHERE id = ? AND status = 'pending'")
      .bind(await sha256(token), now + CONFIRM_TTL_MS, now, id)
      .run();
  }
}

async function confirm(request: Request, env: WaitlistEnv, url: URL): Promise<Response> {
  if (request.method === "GET") {
    const t = url.searchParams.get("t") ?? "";
    return confirmPage("Confirm your email", "Press the button to join the Baking Soda waitlist.", "/confirm", { t }, "Confirm");
  }
  if (request.method !== "POST") return page("Not allowed", "<h1>Not allowed</h1>", 405);
  const form = await request.formData().catch(() => null);
  const t = String(form?.get("t") ?? "");
  const result = t
    ? await env.DB.prepare(
        "UPDATE waitlist SET status = 'confirmed', confirmed_at = ?, confirm_hash = NULL WHERE confirm_hash = ? AND status = 'pending' AND confirm_exp > ?",
      )
        .bind(Date.now(), await sha256(t), Date.now())
        .run()
    : null;
  if (result?.meta.changes === 1) {
    return page("You're on the list", "<h1>You're on the list.</h1><p>We'll email your invite code when it's your turn.</p>");
  }
  return page(
    "Link expired",
    `<h1>This link has expired or was already used.</h1><p>If you haven't confirmed yet, join again from <a href="/">nacho3.org</a> to get a new link.</p>`,
    400,
  );
}

async function unsubscribe(request: Request, env: WaitlistEnv, url: URL): Promise<Response> {
  if (request.method === "GET") {
    const t = url.searchParams.get("t") ?? "";
    const esc = t.replace(/[^A-Za-z0-9._-]/g, "");
    return page(
      "Unsubscribe",
      `<h1>Leave the waitlist?</h1><p>Unsubscribe stops all email. Delete also erases your email address from our database.</p>
<form method="post" action="/unsubscribe"><input type="hidden" name="t" value="${esc}"><button type="submit" name="action" value="unsubscribe">Unsubscribe</button><button class="secondary" type="submit" name="action" value="delete">Delete my data</button></form>`,
    );
  }
  if (request.method !== "POST") return page("Not allowed", "<h1>Not allowed</h1>", 405);

  // RFC 8058 one-click: mail clients POST "List-Unsubscribe=One-Click" to the URL from the header.
  const form = await request.formData().catch(() => null);
  const t = String(form?.get("t") ?? url.searchParams.get("t") ?? "");
  const action = form?.get("action") === "delete" ? "delete" : "unsubscribe";
  const id = await verifyUnsubToken(t, env.GATE_SECRET);
  if (!id) return page("Invalid link", "<h1>This link isn't valid.</h1>", 400);

  if (action === "delete") {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM invites WHERE waitlist_id = ?").bind(id),
      env.DB.prepare("DELETE FROM waitlist WHERE id = ?").bind(id),
    ]);
    return page("Deleted", "<h1>Your data has been deleted.</h1><p>Database backups expire within 30 days.</p>");
  }
  await env.DB.prepare("UPDATE waitlist SET status = 'unsubscribed' WHERE id = ?").bind(id).run();
  return page("Unsubscribed", "<h1>You're unsubscribed.</h1><p>You won't get any more email from Baking Soda.</p>");
}

/** Redeems a single-use invite code. Returns true exactly once per code. */
export async function redeemInvite(env: WaitlistEnv, request: Request, code: string): Promise<boolean> {
  const { success } = await env.RL_REDEEM.limit({ key: clientIp(request) });
  if (!success || !code) return false;
  const hash = await sha256(normalizeCode(code));
  const now = Date.now();
  const result = await env.DB.prepare(
    "UPDATE invites SET redeemed_at = ? WHERE code_hash = ? AND redeemed_at IS NULL AND expires_at > ? RETURNING waitlist_id",
  )
    .bind(now, hash, now)
    .first<{ waitlist_id: string }>();
  if (!result) return false;
  await env.DB.prepare("UPDATE waitlist SET status = 'redeemed' WHERE id = ?").bind(result.waitlist_id).run();
  return true;
}

/** Daily: send pending confirmations, send an invite wave, delete stale pending signups. */
export async function runCron(env: WaitlistEnv): Promise<void> {
  const now = Date.now();
  const stats = { confirmations: 0, invites: 0, invitesFailed: 0, purged: 0 };

  if (canSend(env)) {
    const pending = await env.DB.prepare(
      "SELECT id, email FROM waitlist WHERE status = 'pending' AND confirm_sent_at IS NULL ORDER BY created_at LIMIT 50",
    ).all<{ id: string; email: string }>();
    for (const row of pending.results) {
      await sendConfirmation(env, row.id, row.email);
      stats.confirmations++;
    }

    const ctx = { targetingKey: "cron" };
    const enabled = await env.FLAGS.getBooleanValue("invites-enabled", false, ctx);
    const batch = Math.max(0, Math.min(500, Math.floor(await env.FLAGS.getNumberValue("invite-batch-size", 0, ctx))));
    if (enabled && batch > 0) {
      const wave = await env.DB.prepare(
        "SELECT id, email FROM waitlist WHERE status = 'confirmed' ORDER BY confirmed_at LIMIT ?",
      )
        .bind(batch)
        .all<{ id: string; email: string }>();
      for (const row of wave.results) {
        const code = newInviteCode();
        const hash = await sha256(normalizeCode(code));
        await env.DB.prepare("INSERT INTO invites (code_hash, waitlist_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
          .bind(hash, row.id, now, now + INVITE_TTL_MS)
          .run();
        const unsub = await unsubToken(row.id, env.GATE_SECRET);
        if (await send(env, row.email, inviteMail(origin(env), code, unsub, env.MAILING_ADDRESS ?? ""), unsub, row.id)) {
          await env.DB.prepare("UPDATE waitlist SET status = 'invited', invited_at = ? WHERE id = ?").bind(now, row.id).run();
          stats.invites++;
        } else {
          await env.DB.prepare("DELETE FROM invites WHERE code_hash = ?").bind(hash).run();
          stats.invitesFailed++;
        }
      }
    }
  }

  const purge = await env.DB.prepare("DELETE FROM waitlist WHERE status = 'pending' AND created_at < ?")
    .bind(now - PENDING_RETENTION_MS)
    .run();
  stats.purged = purge.meta.changes ?? 0;
  console.log(JSON.stringify({ cron: "waitlist", sending: canSend(env), ...stats }));
}
