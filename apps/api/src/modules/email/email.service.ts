import { Injectable, Logger } from '@nestjs/common';

export interface WelcomeEmailInput {
  email: string;
  name: string;
  username: string;
  /** Plaintext password, available only at registration time (never stored). */
  password: string;
  transactionPassword?: string;
  referralCode: string;
  sponsorCode?: string;
  registeredAt: Date;
  phone?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Transactional email via the Resend HTTP API (no SDK dependency).
 * Sending is best-effort: when RESEND_API_KEY is not configured or the API
 * call fails, this logs a warning and returns false instead of throwing, so
 * registration never fails because of email.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  async sendWelcomeEmail(input: WelcomeEmailInput): Promise<boolean> {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      this.logger.warn('RESEND_API_KEY is not configured; welcome email skipped.');
      return false;
    }
    const from = process.env.MAIL_FROM?.trim() || 'RIXOS <no-reply@rixos.tech>';
    const loginUrl = `${(process.env.PUBLIC_APP_URL?.trim() || 'https://rixos.tech').replace(/\/+$/, '')}/portal/login`;
    const registeredAtText = input.registeredAt.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const rows: Array<[string, string]> = [
      ['Name', input.name],
      ['Login ID', input.username],
      ['Password', input.password],
      ...(input.transactionPassword ? [['Txn Password', input.transactionPassword] as [string, string]] : []),
      ['Referral ID', input.referralCode],
      ...(input.sponsorCode ? [['Sponsor Code', input.sponsorCode] as [string, string]] : []),
      ['Register Date', registeredAtText],
      ['Email ID', input.email],
      ...(input.phone ? [['Mobile No.', input.phone] as [string, string]] : []),
    ];

    const htmlRows = rows
      .map(
        ([label, value]) =>
          `<tr><td style="padding:10px 14px;color:#94a3b8;font-size:13px;border-bottom:1px solid #1e293b;width:40%">${escapeHtml(label)}</td><td style="padding:10px 14px;color:#f8fafc;font-size:13px;font-weight:700;border-bottom:1px solid #1e293b">${escapeHtml(value)}</td></tr>`,
      )
      .join('');

    const html = `<!doctype html>
<html><body style="margin:0;background:#05030d;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="background:linear-gradient(150deg,#17102c,#0d0819);border:1px solid #262626;border-radius:20px;padding:28px 24px">
    <div style="font-size:11px;letter-spacing:3px;color:#f59e0b;font-weight:bold">RIXOS GLOBAL</div>
    <h1 style="color:#ffffff;font-size:24px;margin:12px 0 6px">Welcome, ${escapeHtml(input.name)}</h1>
    <p style="color:#cbd5e1;font-size:14px;line-height:1.6;margin:0 0 16px">Your registration is successful. Please find your login details below and save them safely &mdash; you will need them every time you login.</p>
    <table style="width:100%;border-collapse:collapse;background:#0b0618;border-radius:12px;overflow:hidden">
      ${htmlRows}
    </table>
    <div style="text-align:center;margin:24px 0 6px">
      <a href="${escapeHtml(loginUrl)}" style="display:inline-block;background:#ffffff;color:#17102c;font-weight:bold;font-size:14px;text-decoration:none;padding:13px 34px;border-radius:999px">Login Now</a>
    </div>
    <p style="color:#94a3b8;font-size:12px;line-height:1.6;text-align:center;margin:16px 0 0">Never share your password with anyone. If you did not create this account, please ignore this email.</p>
  </div>
</div>
</body></html>`;

    const text = [
      `Welcome to RIXOS Global, ${input.name}`,
      '',
      'Your registration is successful. Please find your login details below:',
      '',
      ...rows.map(([label, value]) => `${label}: ${value}`),
      '',
      `Login: ${loginUrl}`,
      '',
      'Please save your Login ID and Password safely. Never share your password with anyone.',
    ].join('\n');

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [input.email],
          subject: 'Welcome to RIXOS Global \u2014 Your Login Details',
          html,
          text,
        }),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 300);
        this.logger.warn(`Welcome email to ${input.email} failed (${res.status}): ${detail}`);
        return false;
      }
      return true;
    } catch (err) {
      this.logger.warn(
        `Welcome email to ${input.email} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }
}
