import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAN_DEFAULTS } from '@tool-school/shared';
import { config } from 'dotenv';
import { z } from 'zod';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(currentDir, '../../../.env') });

const booleanStringSchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  EMBED_WORKER: booleanStringSchema.default(false),
  REQUIRE_WORKER_HEARTBEAT: booleanStringSchema.default(false),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  INTERNAL_WEB_URL: z.string().url().optional(),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  TRUST_CLOUDFLARE_IP_HEADER: booleanStringSchema.default(false),
  GITHUB_TOKEN: z.string().min(1).optional(),
  API_GLOBAL_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(30).max(5000).default(240),
  API_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(30000),
  REVALIDATE_SECRET: z.string().min(16).default('dev-revalidate-secret-change-me'),
  RAG_REINDEX_SECRET: z.string().min(16).optional(),
  DATABASE_URL: z.string().min(1),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(15),
  DB_QUERY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(20000),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  DB_SSL_REJECT_UNAUTHORIZED: booleanStringSchema.optional(),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  BETTER_AUTH_SECRET: z.string().min(16),
  SIGNED_TOKEN_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().default('http://localhost:4000'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  S3_ENDPOINT: z.string().url().default('http://localhost:9000'),
  S3_PUBLIC_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().min(1).default('auto'),
  S3_BUCKET: z.string().min(1).default('tool-school-assets'),
  S3_ACCESS_KEY_ID: z.string().min(1).default('minioadmin'),
  S3_SECRET_ACCESS_KEY: z.string().min(1).default('minioadmin_dev_password'),
  S3_FORCE_PATH_STYLE: booleanStringSchema.default(true),
  OPENROUTER_API_KEY: z.string().default('replace-with-openrouter-api-key'),
  OPENROUTER_CHAT_MODEL: z.string().default('google/gemini-2.5-flash'),
  OPENROUTER_MAX_CHAT_MODEL: z.string().default('openai/gpt-4o'),
  OPENROUTER_FALLBACK_CHAT_MODEL: z.string().optional(),
  OPENROUTER_TITLE_MODEL: z.string().optional(),
  OPENROUTER_QUIZ_MODEL: z.string().default('openai/gpt-4o-mini'),
  OPENROUTER_EMBEDDING_MODEL: z.string().default('openai/text-embedding-3-small'),
  OPENROUTER_MODEL_PRICING_JSON: z.string().optional(),
  AI_FREE_MONTHLY_MESSAGE_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .default(PLAN_DEFAULTS.freeMonthlyMessageLimit),
  AI_PRO_MONTHLY_MESSAGE_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .default(PLAN_DEFAULTS.proMonthlyMessageLimit),
  AI_MAX_MONTHLY_MESSAGE_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .default(PLAN_DEFAULTS.maxMonthlyMessageLimit),
  AI_FREE_MONTHLY_QUIZ_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .default(PLAN_DEFAULTS.freeMonthlyQuizLimit),
  AI_RATE_LIMIT_PER_MINUTE: z.coerce
    .number()
    .int()
    .min(1)
    .default(PLAN_DEFAULTS.freeRateLimitPerMinute),
  AI_CIRCUIT_BREAKER_MONTHLY_USD_CAP: z.coerce.number().positive().optional(),
  PAYMENT_PROVIDER: z.enum(['MIDTRANS', 'STRIPE']).default('MIDTRANS'),
  MIDTRANS_SERVER_KEY: z.string().min(1).default('SB-Mid-server-replace-me'),
  MIDTRANS_CLIENT_KEY: z.string().min(1).default('SB-Mid-client-replace-me'),
  MIDTRANS_IS_PRODUCTION: booleanStringSchema.default(false),
  STRIPE_SECRET_KEY: z.string().min(1).default('sk_test_replace-me'),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).default('whsec_replace-me'),
  AI_PRO_PRICE_IDR: z.coerce
    .number()
    .int()
    .min(1000)
    .default(PLAN_DEFAULTS.proMonthlyPriceIdr),
  AI_MAX_PRICE_IDR: z.coerce
    .number()
    .int()
    .min(1000)
    .default(PLAN_DEFAULTS.maxMonthlyPriceIdr),
  AI_ANNUAL_DISCOUNT_PERCENT: z.coerce
    .number()
    .int()
    .min(0)
    .max(50)
    .default(PLAN_DEFAULTS.annualDiscountPercent),
  PLATFORM_FEE_PERCENT: z.coerce.number().int().min(0).max(50).default(10),
  INVOICE_VAT_PERCENT: z.coerce.number().min(0).max(25).default(0),
  COMPANY_NPWP: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('Tool School <noreply@toolschool.dev>'),
  FONNTE_API_TOKEN: z.string().optional(),
  WHATSAPP_CLOUD_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_CLOUD_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('en_US'),
  WHATSAPP_TEMPLATE_WELCOME: z.string().default('tool_school_welcome_enrollment'),
  WHATSAPP_TEMPLATE_LAB_COMPLETED: z.string().default('tool_school_lab_verified'),
  WHATSAPP_TEMPLATE_CERTIFICATE: z.string().default('tool_school_certificate_issued'),
  WHATSAPP_TEMPLATE_NUDGE: z.string().default('tool_school_progress_nudge'),
  PROGRESS_NUDGE_CRON: z.string().default('0 2 * * *'),
  SUBSCRIPTION_LIFECYCLE_CRON: z.string().default('0 3 * * *'),
  SENTRY_DSN: z.string().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info')
}).superRefine((data, ctx) => {
  if (data.NODE_ENV !== 'production') {
    return;
  }

  if (
    data.BETTER_AUTH_SECRET.length < 32 ||
    /dev-|replace-me|change-me/i.test(data.BETTER_AUTH_SECRET)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['BETTER_AUTH_SECRET'],
      message:
        'BETTER_AUTH_SECRET must be at least 32 characters and not use a placeholder value in production'
    });
  }

  if (
    data.REVALIDATE_SECRET === 'dev-revalidate-secret-change-me' ||
    /replace-me/i.test(data.REVALIDATE_SECRET)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['REVALIDATE_SECRET'],
      message: 'REVALIDATE_SECRET must not use a default or placeholder value in production'
    });
  }

  if (
    data.S3_SECRET_ACCESS_KEY === 'minioadmin_dev_password' ||
    data.S3_SECRET_ACCESS_KEY === 'minioadmin_prod_password'
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['S3_SECRET_ACCESS_KEY'],
      message: 'S3_SECRET_ACCESS_KEY must not use a default password in production'
    });
  }

  if (
    !data.SIGNED_TOKEN_SECRET ||
    data.SIGNED_TOKEN_SECRET.length < 32 ||
    /dev-|replace-me|change-me/i.test(data.SIGNED_TOKEN_SECRET)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['SIGNED_TOKEN_SECRET'],
      message:
        'SIGNED_TOKEN_SECRET must be set to at least 32 characters without placeholder values in production'
    });
  }

  if (
    data.PAYMENT_PROVIDER === 'MIDTRANS' &&
    /replace-me|placeholder/i.test(data.MIDTRANS_SERVER_KEY)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['MIDTRANS_SERVER_KEY'],
      message:
        'MIDTRANS_SERVER_KEY must be configured with a real key in production when PAYMENT_PROVIDER is MIDTRANS'
    });
  }

  if (data.PAYMENT_PROVIDER === 'STRIPE') {
    if (/replace-me/i.test(data.STRIPE_SECRET_KEY)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STRIPE_SECRET_KEY'],
        message: 'STRIPE_SECRET_KEY must be configured when PAYMENT_PROVIDER is STRIPE'
      });
    }
    if (/replace-me/i.test(data.STRIPE_WEBHOOK_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STRIPE_WEBHOOK_SECRET'],
        message: 'STRIPE_WEBHOOK_SECRET must be configured when PAYMENT_PROVIDER is STRIPE'
      });
    }
  }
});

export type ApiEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  const parsed = envSchema.safeParse({
    ...source,
    API_PORT: source.PORT ?? source.API_PORT
  });

  if (!parsed.success) {
    const formatted = parsed.error.flatten().fieldErrors;
    throw new Error(`Invalid environment configuration: ${JSON.stringify(formatted)}`);
  }
  return parsed.data;
}

export const env = loadEnv();

export function resolveDbSslRejectUnauthorized(
  config: Pick<ApiEnv, 'NODE_ENV' | 'DB_SSL_REJECT_UNAUTHORIZED'> = env
): boolean {
  if (config.DB_SSL_REJECT_UNAUTHORIZED !== undefined) {
    return config.DB_SSL_REJECT_UNAUTHORIZED;
  }
  return config.NODE_ENV === 'production';
}

export function resolveAllowedCorsOrigins(
  config: Pick<ApiEnv, 'NEXT_PUBLIC_APP_URL' | 'CORS_ALLOWED_ORIGINS'> = env
): string[] {
  const origins = new Set<string>();
  origins.add(config.NEXT_PUBLIC_APP_URL.replace(/\/+$/, ''));
  if (config.CORS_ALLOWED_ORIGINS) {
    for (const raw of config.CORS_ALLOWED_ORIGINS.split(',')) {
      const cleaned = raw.trim().replace(/\/+$/, '');
      if (cleaned) {
        origins.add(cleaned);
      }
    }
  }
  return Array.from(origins);
}
