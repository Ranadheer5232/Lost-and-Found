import { z } from "zod";

const DEV_AUTH_SECRET = "local-dev-secret-change-in-production-32chars";
const DEV_CRON_SECRET = "local-dev-cron-secret-change-in-prod";
const DEV_ENCRYPTION_KEYS =
  "v1=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const KNOWN_PLACEHOLDER_SECRETS = new Set([
  DEV_AUTH_SECRET,
  DEV_CRON_SECRET,
  DEV_ENCRYPTION_KEYS,
  "replace-with-32-plus-char-random-secret-key",
  "replace-with-cron-secret",
]);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),
  DEMO_MODE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  MONGODB_URI: z.string().default("mongodb://127.0.0.1:27017/campus_lost_found"),
  AUTH_SECRET: z.string().min(16).default(DEV_AUTH_SECRET),
  FIELD_ENCRYPTION_KEYS: z.string().default(DEV_ENCRYPTION_KEYS),
  FIELD_ENCRYPTION_ACTIVE_VERSION: z.string().default("v1"),
  STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  LOCAL_STORAGE_DIR: z.string().default(".data/uploads"),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  REDIS_URL: z.string().optional(),
  CRON_SECRET: z.string().default(DEV_CRON_SECRET),
  OPENAI_API_KEY: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv && process.env.NODE_ENV !== "test") {
    return cachedEnv;
  }
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }

  // Enforce strong non-default secrets at production runtime (skip during `next build` page collection)
  if (
    parsed.data.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const insecure: string[] = [];
    if (!process.env.AUTH_SECRET || KNOWN_PLACEHOLDER_SECRETS.has(parsed.data.AUTH_SECRET)) {
      insecure.push("AUTH_SECRET");
    }
    if (!process.env.CRON_SECRET || KNOWN_PLACEHOLDER_SECRETS.has(parsed.data.CRON_SECRET)) {
      insecure.push("CRON_SECRET");
    }
    if (
      !process.env.FIELD_ENCRYPTION_KEYS ||
      KNOWN_PLACEHOLDER_SECRETS.has(parsed.data.FIELD_ENCRYPTION_KEYS)
    ) {
      insecure.push("FIELD_ENCRYPTION_KEYS");
    }
    if (insecure.length > 0) {
      throw new Error(
        `Insecure or missing production secret(s): ${insecure.join(", ")}. Set unique random values before running in production.`,
      );
    }
  }

  cachedEnv = parsed.data;
  return parsed.data;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
