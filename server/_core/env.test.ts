import { describe, expect, it } from "vitest";
import { productionConfigIssues } from "./env";

const validProductionEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "mysql://user:pass@db.example.test:3306/xauterminal",
  MANUS_JWT_SECRET: "j".repeat(40),
  AUTOMATION_SECRET: "a".repeat(40),
};

describe("productionConfigIssues", () => {
  it("accepts a complete baseline production configuration with live trading disabled", () => {
    expect(productionConfigIssues(validProductionEnv)).toEqual([]);
  });

  it("rejects missing database configuration", () => {
    const issues = productionConfigIssues({
      ...validProductionEnv,
      DATABASE_URL: "postgres://db.example.test/app",
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.stringContaining("MySQL"),
      ])
    );
  });

  it("accepts a deployment without the scheduler secret while live trading is disabled", () => {
    const issues = productionConfigIssues({
      ...validProductionEnv,
      AUTOMATION_SECRET: "",
      DIRECT_LIVE_ENABLED: "false",
    });
    expect(issues).toEqual([]);
  });

  it("rejects a configured scheduler secret that is too short", () => {
    const issues = productionConfigIssues({
      ...validProductionEnv,
      AUTOMATION_SECRET: "short",
      DIRECT_LIVE_ENABLED: "false",
    });
    expect(issues).toEqual(
      expect.arrayContaining([expect.stringContaining("AUTOMATION_SECRET")])
    );
  });

  it("requires the session signing secret in production", () => {
    const issues = productionConfigIssues({
      ...validProductionEnv,
      MANUS_JWT_SECRET: "",
    });
    expect(issues).toEqual(
      expect.arrayContaining([expect.stringContaining("MANUS_JWT_SECRET")])
    );
  });

  it("requires persistent runtime pairing and valid live encryption key only when enabled", () => {
    const issues = productionConfigIssues({
      ...validProductionEnv,
      AUTO_TRADE_WORKER_ENABLED: "true",
      DIRECT_LIVE_ENABLED: "true",
      EXCHANGE_ENCRYPTION_KEY: "invalid",
      AUTOMATION_SECRET: "short",
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.stringContaining("AUTO_TRADE_PERSISTENT_RUNTIME"),
        expect.stringContaining("EXCHANGE_ENCRYPTION_KEY"),
        expect.stringContaining("AUTOMATION_SECRET"),
      ])
    );
  });
});
