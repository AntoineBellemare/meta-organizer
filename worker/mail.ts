import type { Env } from './env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends through the send_email binding. Without one (or without MAIL_FROM) the mail is logged. */
export async function sendMail(env: Env, mail: Mail): Promise<void> {
  if (!env.MAILER || !env.MAIL_FROM) {
    console.log(`[mail:log] to=${mail.to} subject=${mail.subject}\n${mail.text}`);
    return;
  }
  await env.MAILER.send({
    from: { name: 'Organizer', email: env.MAIL_FROM },
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/** Minimal HTML shell shared by reminder and digest emails. */
export function emailHtml(heading: string, body: string, appUrl: string): string {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f9f9f7;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#0b0b0b">
<div style="max-width:560px;margin:0 auto;background:#fcfcfb;border:1px solid #e1e0d9;border-radius:12px;padding:24px">
<h1 style="font-size:18px;margin:0 0 16px">${escapeHtml(heading)}</h1>
${body}
<p style="margin:24px 0 0;font-size:12px;color:#52514e"><a href="${appUrl}" style="color:#2a78d6">Open the organizer</a> to change reminders and digest settings.</p>
</div></body></html>`;
}
