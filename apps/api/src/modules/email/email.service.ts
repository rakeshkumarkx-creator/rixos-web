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
        ([label, value], i) =>
          `<tr><td width="38%" valign="top" style="width:38%;padding:10px 12px;color:#92400e;background-color:${i % 2 === 0 ? '#fffbeb' : '#ffffff'};font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.4;border-bottom:1px solid #fde68a;word-break:break-word;">${escapeHtml(label)}</td><td width="62%" valign="top" style="width:62%;padding:10px 12px;color:#292524;background-color:${i % 2 === 0 ? '#fffbeb' : '#ffffff'};font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.4;font-weight:bold;border-bottom:1px solid #fde68a;word-break:break-all;overflow-wrap:anywhere;">${escapeHtml(value)}</td></tr>`,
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
<body style="margin:0;padding:0;background-color:#fef9ec;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;" bgcolor="#fef9ec">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#fef9ec;width:100%;margin:0;padding:0;" bgcolor="#fef9ec">
<tr><td align="center" style="padding:20px 12px;">
<table role="presentation" width="100%" align="center" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border:1px solid #f0d48a;border-radius:20px;overflow:hidden;" bgcolor="#ffffff">
<tr><td align="center" bgcolor="#fef3c7" style="background-color:#fef3c7;padding:28px 22px 20px 22px;text-align:center;">
<div style="font-size:42px;line-height:1.1;">🎉 🏆</div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:3px;color:#b45309;font-weight:bold;margin-top:10px;">RIXOS GLOBAL</div>
<div style="font-family:Arial,Helvetica,sans-serif;color:#451a03;font-size:24px;line-height:1.3;font-weight:bold;margin:8px 0 8px 0;">🎉 Congratulations, ${escapeHtml(input.name)}!</div>
<div style="font-family:Arial,Helvetica,sans-serif;color:#57534e;font-size:14px;line-height:1.6;">Welcome to RIXOS Global! Your registration is successful 🎉<br>Please find your login details below and save them safely &mdash; you will need them every time you login.</div>
</td></tr>
<tr><td bgcolor="#f59e0b" style="background-color:#f59e0b;height:4px;line-height:4px;font-size:4px;">&nbsp;</td></tr>
<tr><td style="padding:16px 14px 0 14px;background-color:#ffffff;" bgcolor="#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;border-collapse:collapse;background-color:#ffffff;border:1px solid #fde68a;border-radius:14px;overflow:hidden;" bgcolor="#ffffff">
${htmlRows}
</table>
</td></tr>
<tr><td align="center" style="padding:24px 22px 4px 22px;background-color:#ffffff;" bgcolor="#ffffff">
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" bgcolor="#f59e0b" style="border-radius:999px;background-color:#f59e0b;border:1px solid #d97706;">
<a href="${escapeHtml(loginUrl)}" target="_blank" style="display:inline-block;padding:13px 38px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#451a03 !important;text-decoration:none;border-radius:999px;">🎉 Login Now</a>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:14px 26px 26px 26px;text-align:center;background-color:#ffffff;" bgcolor="#ffffff">
<span style="font-family:Arial,Helvetica,sans-serif;color:#78716c;font-size:12px;line-height:1.6;">Never share your password with anyone. If you did not create this account, please ignore this email.</span><br>
<span style="font-family:Arial,Helvetica,sans-serif;color:#b45309;font-size:12px;line-height:1.6;font-weight:bold;">Thank you for joining RIXOS Global 🏆</span>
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
