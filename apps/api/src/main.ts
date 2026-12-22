import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';

// Prisma BigInt columns (e.g. DepositRequest.blockNumber) cannot be serialized
// by JSON.stringify by default, which turned deposit/withdrawal list responses
// into 500s once a real on-chain payment populated blockNumber. Serialize
// BigInt values as strings globally.
(BigInt.prototype as unknown as { toJSON?: () => string }).toJSON = function () {
  return this.toString();
};

interface HttpReq {
  method: string;
  path: string;
  ip?: string;
  socket?: { remoteAddress?: string };
}

interface HttpRes {
  setHeader(name: string, value: string): void;
  status(code: number): { json(body: unknown): void };
}

function createAuthRateLimiter(windowMs = 60_000, maxRequests = 30) {
  const hits = new Map<string, number[]>();
  return (req: HttpReq, res: HttpRes, next: () => void): void => {
    if (req.method !== 'POST' || !['/auth/login', '/auth/register'].includes(req.path)) {
      next();
      return;
    }
    const now = Date.now();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const recent = (hits.get(ip) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        statusCode: 429,
        message: 'Too many authentication attempts. Please try again shortly.',
      });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const expressApp = app.getHttpAdapter().getInstance() as { disable(setting: string): void };
  expressApp.disable('x-powered-by');

  // 30 MB JSON limit: promo banner uploads are stored as data URLs in
  // system settings (20 MB image -> ~27 MB base64). Default body-parser
  // limit (100 KB) would reject those saves with 413.
  app.use(json({ limit: '30mb' }));
  app.use(urlencoded({ extended: true, limit: '30mb' }));

  app.use((_req: HttpReq, res: HttpRes, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(createAuthRateLimiter());

  const configuredOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  // Always include local-preview origins so a localhost frontend can reach this
  // API during development; production origins come from CORS_ORIGINS.
  const previewOrigins = [
    'http://localhost:3001',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:3001',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
  ];
  app.enableCors({
    origin: [...new Set([...configuredOrigins, ...previewOrigins, 'https://rixos-portal.vercel.app', 'https://rixos-web.vercel.app'])],
    credentials: true,
  });
  // Railway (and most PaaS hosts) inject PORT — honour it first, fall back to API_PORT/4000 locally.
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
  await app.listen(port);
}

void bootstrap();
