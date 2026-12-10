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
  REVALIDATE_SECRET: z.string().min(16).default('dev-revalidate-secret-change-me'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  BETTER_AUTH_SECRET: z.string().min(16),
  BETTER_AUTH_URL: z.string().url().default('http://localhost:4000'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  S3_ENDPOINT: z.string().url().default('http://localhost:9000'),
  S3_REGION: z.string().min(1).default('auto'),
  S3_BUCKET: z.string().min(1).default('tool-school-assets'),
  S3_ACCESS_KEY_ID: z.string().min(1).default('minioadmin'),
  S3_SECRET_ACCESS_KEY: z.string().min(1).default('minioadmin_dev_password'),
  S3_FORCE_PATH_STYLE: booleanStringSchema.default(true),
  OPENROUTER_API_KEY: z.string().default('replace-with-openrouter-api-key'),
  OPENROUTER_CHAT_MODEL: z.string().default('google/gemini-2.5-flash'),
  OPENROUTER_MAX_CHAT_MODEL: z.string().default('openai/gpt-4o'),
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
});

export type ApiEnv = z.infer<typeof envSchema>;

export function loadEnv(): ApiEnv {
  const parsed = envSchema.safeParse({
    ...process.env,
    API_PORT: process.env.PORT ?? process.env.API_PORT
  });

  if (!parsed.success) {
    const formatted = parsed.error.flatten().fieldErrors;
    throw new Error(`Invalid environment configuration: ${JSON.stringify(formatted)}`);
  }
  return parsed.data;
}

export const env = loadEnv();
