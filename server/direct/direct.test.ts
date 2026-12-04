import { afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { openSecret, sealSecret } from "./crypto";
import { mexcSignature, roundToStep, type DirectInstrument } from "./mexc";
import {
  assertEnvironmentAllowed,
  DirectTradeError,
  validateOrderShape,
} from "./service";

afterEach(() => vi.unstubAllEnvs());

const instrument: DirectInstrument = {
  symbol: "XAUT_USDT",
  assetClass: "xau",
  status: "Trading",
  tickSize: 0.01,
  qtyStep: 0.001,
  minQty: 0.001,
  maxQty: 100,
  bid: 2400,
  ask: 2400.5,
  last: 2400.2,
  mark: 2400.2,
};

describe("direct exchange secrets", () => {
  it("round-trips a secret bound to its owner", () => {
    vi.stubEnv("EXCHANGE_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    const sealed = sealSecret("api-secret-value", "user-1:mexc:demo");
    expect(sealed).not.toContain("api-secret-value");
    expect(openSecret(sealed, "user-1:mexc:demo")).toBe("api-secret-value");
  });

  it("rejects a secret opened with another owner or a tampered payload", () => {
    vi.stubEnv("EXCHANGE_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    const sealed = sealSecret("api-secret-value", "user-1:mexc:demo");
    expect(() => openSecret(sealed, "user-2:mexc:demo")).toThrow(
      /tidak dapat dibuka/
    );
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => openSecret(parts.join("."), "user-1:mexc:demo")).toThrow(
      /tidak dapat dibuka/
    );
  });

  it("fails closed when the encryption key is missing", () => {
    vi.stubEnv("EXCHANGE_ENCRYPTION_KEY", "");
    expect(() => sealSecret("x", "aad")).toThrow(/EXCHANGE_ENCRYPTION_KEY/);
  });
});

describe("mexc adapter", () => {
  it("signs requests with the documented HMAC payload order", () => {
    expect(mexcSignature("secret", "1700000000000", "key", "payload")).toBe(
      "1648cd938f6253e0fae1201b2cf0dd8bb6d3eb8d168ea0e47e44da4ffdb5eee4"
    );
  });

  it("rounds quantity down to the exchange step", () => {
    expect(roundToStep(0.0019, 0.001)).toBe(0.001);
    expect(roundToStep(12.3456, 0.01)).toBe(12.34);
    expect(Number.isNaN(roundToStep(1, 0))).toBe(true);
  });
});

describe("direct order validation", () => {
  it("accepts a valid buy with stop and target on the correct sides", () => {
    expect(
      validateOrderShape(instrument, {
        side: "buy",
        qty: 0.01,
        stopLoss: 2380,
        takeProfit: 2450,
      })
    ).toMatchObject({
      qty: 0.01,
    });
  });

  it("rejects stop/target on the wrong side of the market", () => {
    expect(() =>
      validateOrderShape(instrument, {
        side: "buy",
        qty: 0.01,
        stopLoss: 2410,
        takeProfit: null,
      })
    ).toThrow(DirectTradeError);
    expect(() =>
      validateOrderShape(instrument, {
        side: "sell",
        qty: 0.01,
        stopLoss: 2390,
        takeProfit: null,
      })
    ).toThrow(DirectTradeError);
  });

  it("rejects quantities outside the step grid and notional above the cap", () => {
    expect(() =>
      validateOrderShape(instrument, {
        side: "buy",
        qty: 0.0001,
        stopLoss: null,
        takeProfit: null,
      })
    ).toThrow(/Quantity/);
    vi.stubEnv("DIRECT_MAX_NOTIONAL_USDT", "10");
    expect(() =>
      validateOrderShape(instrument, {
        side: "buy",
        qty: 0.01,
        stopLoss: null,
        takeProfit: null,
      })
    ).toThrow(/Notional/);
  });

  it("rejects an instrument that is not currently tradeable", () => {
    expect(() =>
      validateOrderShape(
        { ...instrument, status: "PreLaunch" },
        { side: "buy", qty: 0.01, stopLoss: null, takeProfit: null }
      )
    ).toThrow(/tidak sedang tradeable/);
  });
});

describe("live gating", () => {
  it("keeps mainnet disabled unless DIRECT_LIVE_ENABLED=true", () => {
    vi.stubEnv("DIRECT_LIVE_ENABLED", "");
    expect(() => assertEnvironmentAllowed("live")).toThrow(/dinonaktifkan/);
    expect(() => assertEnvironmentAllowed("demo")).not.toThrow();
    vi.stubEnv("DIRECT_LIVE_ENABLED", "true");
    expect(() => assertEnvironmentAllowed("live")).not.toThrow();
  });
});
