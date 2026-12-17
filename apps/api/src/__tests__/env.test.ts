import { describe, expect, it } from "vitest";
import { parseApiEnv } from "../config/env";

describe("parseApiEnv", () => {
  it("parses valid environment configuration and splits CORS origins", () => {
    const env = parseApiEnv({
      NODE_ENV: "development",
      PORT: "5050",
      MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/learntube",
      CLERK_SECRET_KEY: "sk_test_abc",
      CORS_ORIGINS: "http://localhost:5173, chrome-extension://abcdef"
    });

    expect(env.PORT).toBe(5050);
    expect(env.corsOriginsList).toEqual([
      "http://localhost:5173",
      "chrome-extension://abcdef"
    ]);
  });

  it("throws descriptive error when required variables are missing in production", () => {
    expect(() =>
      parseApiEnv({
        NODE_ENV: "production"
      })
    ).toThrow(/Invalid API environment configuration/);
  });
});
