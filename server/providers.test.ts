import { describe, expect, it } from "vitest";
import { listTradingProviders } from "./providers";

describe("trading provider capability registry", () => {
  it("keeps MT4 and cTrader fail-closed without adapters", () => {
    const providers = listTradingProviders();
    const mt4 = providers.find(provider => provider.id === "mt4-generic");
    const cTrader = providers.find(provider => provider.id === "ctrader");

    expect(mt4).toMatchObject({ canConnect: false, canTrade: false, status: "not_implemented" });
    expect(cTrader).toMatchObject({ canConnect: false, canTrade: false, status: "needs_oauth" });
  });

  it("never returns broker credentials or bridge tokens", () => {
    const serialized = JSON.stringify(listTradingProviders());
    expect(serialized).not.toContain("MT5_BRIDGE_TOKEN");
    expect(serialized).not.toContain("CTRADER_CLIENT_SECRET");
  });
});
