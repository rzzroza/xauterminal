# MEXC integration facts

Verified 2026-12-05 from official sources:

- https://www.mexc.com/api-docs/futures/integration-guide — MEXC Futures API supports REST/WebSocket market data, account, order placement/cancellation, positions, and automation. Private OPEN-API requests use `ApiKey`, `Request-Time`, `Signature`, optional `Recv-Window`; HMAC-SHA256 signs accessKey + timestamp + parameter string. Futures order permissions require KYC; IP-bound API keys are recommended. API keys without IP binding are valid for 90 days.
- https://www.mexc.com/api-docs/futures/account-and-trading-endpoints/place-order — POST `/api/v1/private/order/create`; fields include symbol, price, vol, leverage, side (1 open long, 2 close short, 3 open short, 4 close long), type 5 market, openType, externalOid, stopLossPrice, takeProfitPrice, positionId, reduceOnly; rate limit 4 requests/2 seconds. Success returns `data.orderId` and `data.ts`.
- https://www.mexc.com/api-docs/futures/account-and-trading-endpoints/get-open-positions — GET `/api/v1/private/position/open_positions`; returns symbol, holdVol, positionType (1 long/2 short), openAvgPrice, unRealizedPnl, positionId and state.
- https://www.mexc.com/api-docs/futures/update-log — Futures API maintenance ended 2026-03-31; API base changed to `https://api.mexc.com` on 2026-01-19; order create clarification 2026-04-25; `apiAllowed` is part of contract detail.
- https://www.mexc.com/announcements/article/introducing-api-futures-trading-on-mar-31-2026-17827791534551 — API Futures trading launched 2026-03-31; KYC users can apply for Futures API permissions; API trading fees listed as maker 0.01%, taker 0.05%; regional restrictions may apply.
- https://mexcdevelop.github.io/apidocs/spot_v3_en/ — Spot base `https://api.mexc.com`, header `X-MEXC-APIKEY`, HMAC SHA256 signed endpoints, test order endpoint exists but only validates and does not enter matching engine; HTTP 5xx order execution status is UNKNOWN and must not be blindly retried.

Public endpoint check:
`GET https://api.mexc.com/api/v1/contract/detail` returned these relevant futures contracts with `state=0` and `apiAllowed=true`: `XAUT_USDT`, `PAXG_USDT`, `XAUT_USDC`, `XAUT_USD1` (also non-trading gold-related contracts). XAUT_USDT has settle coin USDT, volume unit 1, price unit 0.01 in the observed response. Treat this as discovery data, not a guarantee for every account/region.

Contract sizing verification on 2026-12-08:
- Official [contract info](https://www.mexc.com/api-docs/futures/market-endpoints/get-contract-info) defines `contractSize` as contract size, `volUnit` as the quantity step, and `minVol`/`maxVol` as order-size limits in contracts. The official [place order API](https://www.mexc.com/api-docs/futures/account-and-trading-endpoints/place-order) names `vol` as order quantity and supports market orders.
- Read-only [XAUT_USDT contract metadata](https://contract.mexc.com/api/v1/contract/detail/country?symbol=XAUT_USDT) returned `contractSize=0.001`, `volUnit=1`, `minVol=1`, `priceUnit=0.01`, `takerFeeRate=0.0004`, `makerFeeRate=0.0001`, `state=0`, and `apiAllowed=true`. These are observed values and may change. The adapter now uses contract size for notional and stop-risk calculations, and current taker fee metadata for round-trip fee reserve. Funding, slippage, fills, stop execution, and `externalOid` behavior remain unverified end-to-end; this metadata check alone does not make Live ready.

Project status at research time:
- Direct backend is Bybit-specific (`server/direct/bybit.ts`, hardcoded exchange="bybit" in store/service).
- User requested remove Valetax/MT4/MT5/cTrader login methods and focus on MEXC auto-trade.
- Live remains disabled by default; do not claim MEXC ready until adapter, reconciliation, tests, and runtime verification exist.
