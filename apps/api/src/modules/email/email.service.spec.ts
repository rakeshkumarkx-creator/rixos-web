import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { EmailService } from './email.service';

const INPUT = {
  email: 'member@example.com',
  name: 'testmember',
  username: 'testmember',
  password: 'Secret@12345',
  transactionPassword: '123456',
  referralCode: 'RX12345678',
  sponsorCode: 'DEMO000001',
  registeredAt: new Date('2026-12-22T05:00:00Z'),
  phone: '9898989898',
};

describe('EmailService welcome email', () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.RESEND_API_KEY;
  let lastUrl = '';
  let lastInit: { method?: string; headers?: Record<string, string>; body?: string } | undefined;

  beforeEach(() => {
    lastUrl = '';
    lastInit = undefined;
    process.env.RESEND_API_KEY = 're_test_key';
    globalThis.fetch = (async (url: string, init?: never) => {
      lastUrl = String(url);
      lastInit = init as never;
      return { ok: true, status: 201, text: async () => '{}' } as Response;
    }) as never;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalKey;
  });

  it('posts welcome email with all login details to Resend', async () => {
    const svc = new EmailService();
    const sent = await svc.sendWelcomeEmail(INPUT);
    assert.equal(sent, true);
    assert.equal(lastUrl, 'https://api.resend.com/emails');
    assert.equal(lastInit?.headers?.Authorization, 'Bearer re_test_key');
    const body = JSON.parse(lastInit?.body ?? '{}') as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
    };
    assert.deepEqual(body.to, ['member@example.com']);
    assert.match(body.from, /@rixos\.tech/);
    assert.match(body.subject, /Welcome to RIXOS/);
    assert.match(body.html, /testmember/);
    assert.match(body.html, /Secret@12345/);
    assert.match(body.html, /123456/);
    assert.match(body.html, /RX12345678/);
    assert.match(body.text, /Login ID: testmember/);
  });

  it('escapes HTML in user-controlled values', async () => {
    const svc = new EmailService();
    await svc.sendWelcomeEmail({ ...INPUT, name: '<script>x</script>' });
    const body = JSON.parse(lastInit?.body ?? '{}') as { html: string };
    assert.doesNotMatch(body.html, /<script>x<\/script>/);
    assert.match(body.html, /&lt;script&gt;/);
  });

  it('skips sending (returns false) when RESEND_API_KEY is not configured', async () => {
    delete process.env.RESEND_API_KEY;
    const svc = new EmailService();
    const sent = await svc.sendWelcomeEmail(INPUT);
    assert.equal(sent, false);
    assert.equal(lastUrl, '');
  });

  it('returns false instead of throwing when Resend responds with an error', async () => {
    globalThis.fetch = (async () =>
      ({ ok: false, status: 403, text: async () => 'domain not verified' }) as Response) as never;
    const svc = new EmailService();
    const sent = await svc.sendWelcomeEmail(INPUT);
    assert.equal(sent, false);
  });
});
