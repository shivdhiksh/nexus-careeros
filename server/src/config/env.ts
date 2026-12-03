import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present (never overrides already-injected Cloud Run / shell env vars)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  GEMINI_API_KEY: z.string().trim().default(''),
  GEMINI_MODEL: z.string().trim().default('gemini-3.5-flash-lite'),
  GEMINI_RPM_LIMIT: z.coerce.number().int().min(1).max(1000).default(5),
  GEMINI_RPD_LIMIT: z.coerce.number().int().min(1).max(10000).default(20),
  NVIDIA_API_KEY: z.string().trim().default(''),
  NVIDIA_BASE_URL: z.string().trim().default('https://integrate.api.nvidia.com/v1'),
  NVIDIA_MODEL: z.string().trim().default('nvidia/nemotron-3.5-lightning-30b-a3b'),
  GITHUB_TOKEN: z.string().trim().default(''),
  FIREBASE_PROJECT_ID: z.string().trim().default(''),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().trim().default(''),
  FIREBASE_AUTH_EMULATOR_HOST: z.string().trim().default(''),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().trim().default(''),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): AppEnv {
  return EnvSchema.parse(process.env);
}
