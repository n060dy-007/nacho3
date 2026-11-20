import { escapeHtml } from "./util";

export interface MailEnv {
  EMAIL?: SendEmail;
  EMAIL_FROM?: string;
  MAILING_ADDRESS?: string;
  SITE_ORIGIN?: string;
}

type Mail = { subject: string; text: string; html: string };

/** True only when sending is fully configured. Without a postal address we don't send (CAN-SPAM). */
export function canSend(env: MailEnv): boolean {
  return Boolean(env.EMAIL && env.EMAIL_FROM && env.MAILING_ADDRESS);
}

function layout(lines: string[], link: { href: string; label: string }, unsubUrl: string, address: string): Mail["html"] {
  const body = lines.map((l) => `<p style="margin:0 0 16px">${escapeHtml(l)}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#fffcf0;color:#100f0f;font:15px/1.6 ui-monospace,Menlo,Consolas,monospace">
<div style="max-width:520px;margin:0 auto">
<p style="margin:0 0 24px;font-weight:600">Baking Soda <span style="color:#878580;font-weight:400">NaHCO₃</span></p>
${body}
<p style="margin:24px 0"><a href="${escapeHtml(link.href)}" style="display:inline-block;padding:10px 16px;border-radius:6px;background:#24837b;color:#fffcf0;text-decoration:none;font-weight:600">${escapeHtml(link.label)}</a></p>
<p style="margin:32px 0 0;color:#878580;font-size:12px">You're getting this because you joined the Baking Soda waitlist at nacho3.org.
<a href="${escapeHtml(unsubUrl)}" style="color:#878580">Unsubscribe or delete your data</a>.<br>${escapeHtml(address)}</p>
</div></body></html>`;
}

export function confirmationMail(origin: string, confirmToken: string, unsubToken: string, address: string): Mail {
  const url = `${origin}/confirm?t=${confirmToken}`;
  const unsub = `${origin}/unsubscribe?t=${unsubToken}`;
  const lines = ["Confirm your email to join the Baking Soda waitlist.", "If you didn't sign up, ignore this email and nothing will happen."];
  return {
    subject: "Confirm your Baking Soda waitlist signup",
    text: `${lines.join("\n\n")}\n\nConfirm: ${url}\n\nUnsubscribe or delete your data: ${unsub}\n${address}\n`,
    html: layout(lines, { href: url, label: "Confirm email" }, unsub, address),
  };
}

export function inviteMail(origin: string, code: string, unsubToken: string, address: string): Mail {
  const url = `${origin}/__gate/beta?code=${encodeURIComponent(code)}`;
  const unsub = `${origin}/unsubscribe?t=${unsubToken}`;
  const lines = [
    "Your invite to Baking Soda is ready.",
    `Your code is ${code}. It works once and expires in 30 days.`,
    "Open the link below, or enter the code on nacho3.org.",
  ];
  return {
    subject: "Your Baking Soda invite",
    text: `${lines.join("\n\n")}\n\nOpen: ${url}\n\nUnsubscribe or delete your data: ${unsub}\n${address}\n`,
    html: layout(lines, { href: url, label: "Open Baking Soda" }, unsub, address),
  };
}

/** Sends one message. Returns false (never throws) so callers can retry on the next cron run. */
export async function send(env: MailEnv, to: string, mail: Mail, unsubToken: string, logId: string): Promise<boolean> {
  if (!canSend(env)) {
    console.log(JSON.stringify({ mail: "skipped", reason: "sending not configured", id: logId }));
    return false;
  }
  const origin = env.SITE_ORIGIN ?? "https://nacho3.org";
  try {
    await env.EMAIL!.send({
      to,
      from: { email: env.EMAIL_FROM!, name: "Baking Soda" },
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      headers: {
        "List-Unsubscribe": `<${origin}/unsubscribe?t=${unsubToken}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    console.log(JSON.stringify({ mail: "sent", subject: mail.subject, id: logId }));
    return true;
  } catch (e) {
    console.log(JSON.stringify({ mail: "failed", code: (e as { code?: string }).code, id: logId }));
    return false;
  }
}
