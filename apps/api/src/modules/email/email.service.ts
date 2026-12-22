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
          `<tr><td width="35%" valign="top" style="width:35%;padding:7px 10px;color:#6b7280;background-color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.35;border-bottom:1px solid #e5e7eb;">${escapeHtml(label)}</td><td width="65%" valign="top" style="width:65%;padding:7px 10px;color:#111827;background-color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.35;font-weight:bold;border-bottom:1px solid #e5e7eb;overflow-wrap:break-word;">${escapeHtml(value)}</td></tr>`,
      )
      .join('');

    const html = `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>Welcome to RIXOS Global</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;" bgcolor="#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#ffffff;width:100%;margin:0;padding:0;" bgcolor="#ffffff">
<tr><td align="center" style="padding:12px 10px;">
<table role="presentation" width="100%" align="center" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:520px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;" bgcolor="#ffffff">
<tr><td style="padding:16px 18px 10px 18px;background-color:#ffffff;" bgcolor="#ffffff">
<div style="font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:1.25;font-weight:bold;color:#111827;">🎉 Congratulations, ${escapeHtml(input.name)}!</div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#4b5563;margin-top:4px;">Welcome to RIXOS Global. Your account is ready &mdash; save these details safely.</div>
</td></tr>
<tr><td style="padding:4px 12px 0 12px;background-color:#ffffff;" bgcolor="#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;border-collapse:collapse;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;" bgcolor="#ffffff">
${htmlRows}
</table>
</td></tr>
<tr><td align="center" style="padding:16px 18px 4px 18px;background-color:#ffffff;" bgcolor="#ffffff">
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" bgcolor="#111827" style="border-radius:8px;background-color:#111827;">
<a href="${escapeHtml(loginUrl)}" target="_blank" style="display:inline-block;padding:11px 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:#ffffff !important;text-decoration:none;border-radius:8px;">Login Now</a>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:8px 18px 16px 18px;text-align:center;background-color:#ffffff;" bgcolor="#ffffff">
<span style="font-family:Arial,Helvetica,sans-serif;color:#9ca3af;font-size:11px;line-height:1.5;">Never share your password with anyone.</span>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

    const text = [
      `🎉 Congratulations! Welcome to RIXOS Global, ${input.name}`,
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
          subject: '🎉 Congratulations! Welcome to RIXOS Global \u2014 Your Login Details',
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
