import 'dotenv/config';
import { z } from 'zod';

const envBoolean = z.preprocess(
  (v) => (typeof v === 'string' ? v.toLowerCase() === 'true' : Boolean(v)),
  z.boolean()
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  APP_NAME: z.string().default('DevTrack'),
  DATABASE_URL: z.string().default('postgresql://devtrack:devtrack_dev_password@localhost:5432/devtrack?schema=public'),
  JWT_SECRET: z.string().min(16).default('devtrack-local-jwt-secret-change-in-prod-32c'),
  COOKIE_SECRET: z.string().min(16).default('devtrack-local-cookie-secret-change-in-prod'),
  COOKIE_SECURE: envBoolean.default(false),
  SESSION_TTL_HOURS: z.coerce.number().default(168),
  BCRYPT_ROUNDS: z.coerce.number().min(8).max(14).default(12),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().default(300),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_FILE_SIZE_MB: z.coerce.number().default(50),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('devtrack-evidence'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),
  GITHUB_TOKEN: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: envBoolean.default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('DevTrack <noreply@devtrack.internal>'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
