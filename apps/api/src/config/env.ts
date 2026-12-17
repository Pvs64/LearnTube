import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  CLERK_SECRET_KEY: z.string().min(1, "CLERK_SECRET_KEY is required"),
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLERK_JWT_KEY: z.string().optional(),
  CORS_ORIGINS: z.string().default("http://localhost:5173")
});

export type ApiEnv = z.infer<typeof envSchema> & {
  corsOriginsList: string[];
};

export function parseApiEnv(raw: NodeJS.ProcessEnv = process.env): ApiEnv {
  const effectiveRaw: NodeJS.ProcessEnv =
    raw.NODE_ENV === "test"
      ? {
          MONGODB_URI: "mongodb://127.0.0.1:27017/learntube_test",
          CLERK_SECRET_KEY: "sk_test_mock_key",
          ...raw
        }
      : raw;

  const parsed = envSchema.safeParse(effectiveRaw);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid API environment configuration: ${formatted}`);
  }

  return {
    ...parsed.data,
    corsOriginsList: parsed.data.CORS_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  };
}
