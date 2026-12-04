import { ENV } from "./_core/env";

export type TradingProviderCapability = {
  id: "valetax-mt5" | "mt5-generic" | "mt4-generic" | "ctrader";
  label: string;
  platform: "MT5" | "MT4" | "cTrader";
  status: "available" | "needs_bridge" | "needs_oauth" | "not_implemented";
  canConnect: boolean;
  canTrade: boolean;
  officialWebUrl: string | null;
  detail: string;
};

/**
 * Capability registry is deliberately descriptive, not a credential store.
 * A provider is only marked trade-capable when the server-side adapter/bridge
 * is configured. Browser links are fixed allowlisted URLs, never user input.
 */
export function listTradingProviders(): TradingProviderCapability[] {
  const mt5Ready = Boolean(ENV.mt5BridgeUrl && ENV.mt5BridgeToken);
  const cTraderOAuthReady = Boolean(
    ENV.cTraderClientId && ENV.cTraderClientSecret && ENV.cTraderRedirectUri
  );

  return [
    {
      id: "valetax-mt5",
      label: "Valetax MT5",
      platform: "MT5",
      status: mt5Ready ? "available" : "needs_bridge",
      canConnect: mt5Ready,
      canTrade: mt5Ready,
      officialWebUrl: "https://valetax.com/trading-platforms/meta-trader-5-web-platform/",
      detail: mt5Ready
        ? "Terhubung melalui MT5 bridge server-side; akun Demo/Live harus terisolasi."
        : "Konfigurasikan MT5 bridge dengan terminal Valetax yang sudah login.",
    },
    {
      id: "mt5-generic",
      label: "Broker MT5 lain",
      platform: "MT5",
      status: mt5Ready ? "available" : "needs_bridge",
      canConnect: mt5Ready,
      canTrade: mt5Ready,
      officialWebUrl: null,
      detail: mt5Ready
        ? "Symbol dan server dibaca dari broker bridge; suffix XAU broker tidak diasumsikan."
        : "Membutuhkan bridge MT5 server-side dan konfigurasi account/server broker.",
    },
    {
      id: "mt4-generic",
      label: "Broker MT4",
      platform: "MT4",
      status: "not_implemented",
      canConnect: false,
      canTrade: false,
      officialWebUrl: "https://valetax.com/trading-platforms/",
      detail: "Memerlukan bridge/EA MT4 terpisah; tidak boleh memakai adapter MT5 secara paksa.",
    },
    {
      id: "ctrader",
      label: "cTrader OAuth",
      platform: "cTrader",
      status: cTraderOAuthReady ? "needs_oauth" : "needs_oauth",
      canConnect: false,
      canTrade: false,
      officialWebUrl: "https://help.ctrader.com/open-api/account-authentication/",
      detail: "cTrader membutuhkan aplikasi Open API, redirect URI, OAuth state/PKCE, token refresh, dan adapter order yang belum terpasang.",
    },
  ];
}
