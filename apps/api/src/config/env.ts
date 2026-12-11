import { z } from 'zod';

const csv = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL is required')
      .refine((v) => v.startsWith('postgresql://') || v.startsWith('postgres://'), {
        message: 'DATABASE_URL must be a PostgreSQL connection string',
      }),
    // Connection pool per API instance. Keep DB_POOL_MAX x instances under the Neon pooler's limit.
    DB_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
    DB_POOL_IDLE_MS: z.coerce.number().int().min(1000).max(600_000).default(10_000),
    DB_POOL_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    // Hard cap on a session's life from sign-in, however often it is refreshed (must be >= REFRESH_TTL_DAYS).
    SESSION_ABSOLUTE_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(90),
    AUTH_THROTTLE_LIMIT: z.coerce.number().int().min(1).default(10), // login/register/refresh per minute per IP
    // Optional Postgres schema (used by integration tests to isolate data in a throwaway schema).
    DATABASE_SCHEMA: z
      .string()
      .regex(/^[a-z_][a-z0-9_]{0,62}$/)
      .optional(),
    // Reverse proxies in front of the API that append to X-Forwarded-For (Render: 1). Production only.
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
    // Reconciliation endpoints (FIXES F21): calls per minute per IP, and how long a result is reused.
    RECONCILE_THROTTLE_LIMIT: z.coerce.number().int().min(1).default(2),
    RECONCILE_CACHE_SECONDS: z.coerce.number().int().min(0).max(3600).default(300),
    THROTTLE_LIMIT: z.coerce.number().int().min(1).default(120),
    THROTTLE_TTL_MS: z.coerce.number().int().min(1000).default(60_000),
    CORS_ORIGINS: csv,
    // Browser origins of the customer QR menu website. Allowed by CORS on /public/* only.
    PUBLIC_MENU_ORIGINS: csv,
    // Public requests a minute per IP on the QR menu routes.
    PUBLIC_THROTTLE_LIMIT: z.coerce.number().int().min(1).default(60),
    // Base address of the QR menu website; a table's QR link is {PUBLIC_SITE_URL}/m/{token}.
    PUBLIC_SITE_URL: z.string().url().optional(),
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),

    // ---- Label reader fallback (docs/architecture/LABEL_READER.md). Optional: without the key the
    // route answers 503 and the app keeps only what the phone read on its own.
    GEMINI_API_KEY: z.string().min(20).optional(),
    GEMINI_MODEL: z
      .string()
      .regex(/^[a-z0-9.-]+$/, 'GEMINI_MODEL must be a model name like gemini-3.5-flash-lite')
      .default('gemini-3.5-flash-lite'),
    // Label photos read per minute per IP (each one is a paid call).
    LABEL_READ_THROTTLE_LIMIT: z.coerce.number().int().min(1).default(20),

    // ---- Platform control plane (ADR-001). Optional everywhere: without BOTH keys the admin panel API
    // (/admin/v1) is switched off and answers 503, and the shop API runs normally. A missing admin key
    // must never take the live shop API down.
    // Signs admin tokens. Must differ from JWT_ACCESS_SECRET so the two planes can never share tokens.
    PLATFORM_JWT_SECRET: z
      .string()
      .min(48, 'PLATFORM_JWT_SECRET must be at least 48 characters')
      .optional(),
    // AES-256-GCM key for admin TOTP secrets: 32 random bytes, base64. Generate: openssl rand -base64 32
    PLATFORM_MFA_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, {
        message: 'PLATFORM_MFA_KEY must be 32 bytes, base64-encoded',
      })
      .optional(),
    // Browser origins of the admin web app (added to CORS).
    PLATFORM_ADMIN_ORIGINS: csv,
    // Optional: only these client IPs may reach /admin/v1 at all (empty = any IP).
    PLATFORM_ADMIN_IP_ALLOWLIST: csv,
    // Admin login / MFA attempts per minute, per IP and per email.
    PLATFORM_AUTH_THROTTLE_LIMIT: z.coerce.number().int().min(1).default(5),
  })
  .refine((e) => e.SESSION_ABSOLUTE_TTL_DAYS >= e.REFRESH_TTL_DAYS, {
    path: ['SESSION_ABSOLUTE_TTL_DAYS'],
    message: 'SESSION_ABSOLUTE_TTL_DAYS must be at least REFRESH_TTL_DAYS',
  })
  .refine(
    (e) => e.PLATFORM_JWT_SECRET === undefined || e.PLATFORM_JWT_SECRET !== e.JWT_ACCESS_SECRET,
    {
      path: ['PLATFORM_JWT_SECRET'],
      message: 'PLATFORM_JWT_SECRET must be different from JWT_ACCESS_SECRET',
    },
  );

export type Env = z.infer<typeof envSchema>;

/** Validates process.env once at startup. Fails fast with a readable message (never prints values). */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
