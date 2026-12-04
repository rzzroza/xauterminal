# XAU//TERM MT5 Bridge Contract

The web server is the only caller. The bridge must be bound to a private network or HTTPS endpoint and must require the `Authorization: Bearer <MT5_BRIDGE_TOKEN>` header. Never send a broker password or bridge token to the browser.

All JSON responses must be UTF-8 and match the schemas validated in `server/mt5.ts`. Errors use a non-2xx status and a short `{ "code": "...", "message": "..." }` body; the web server sanitizes the body before returning it to the client.

## Endpoints

- `GET /v1/status?mode=demo|live` returns `{connected, mode, server, accountLogin, tradeAllowed, lastTickAt}`.
- `GET /v1/symbols` returns `{symbols: [{symbol, assetClass, description, digits, contractSize, volumeMin, volumeMax, volumeStep, tickSize, bid, ask, tradeAllowed}]}` where `assetClass` is exactly `xau` or `btc`. The list must come from `symbols_get()`/`symbol_info()`; do not assume `XAUUSD` or `BTCUSD` names. There must be at most one selected/active broker symbol per asset class in an auto-trade configuration.
- `GET /v1/candles?mode=demo|live&symbol=<exact>&timeframe=1m|5m|15m|1h&limit=60..3000` returns `{candles: [{t,o,h,l,c,v}]}` in ascending time order. The final candle may be forming and the server ignores it for signals.
- `GET /v1/quote?mode=demo|live&symbol=<exact>` returns `{symbol,bid,ask,tickTime,tradeAllowed}`. `tickTime` is epoch seconds or milliseconds and must be recent.
- `GET /v1/account?mode=demo|live` returns broker balance, equity, margin, free margin, leverage and trade permission.
- `GET /v1/positions?mode=demo|live` returns open positions with ticket, symbol, side, volume, open/current prices, SL/TP, profit and open time.
- `POST /v1/orders` accepts `{mode, symbol, side, volume, sl, tp, clientOrderId, liveConfirmation}`. The bridge must run symbol metadata normalization and `order_check` before `order_send`, preserve idempotency by `clientOrderId`, and return `{orderId, status, symbol, mode, side, volume, price, message}`.
- `POST /v1/positions/close` accepts `{mode, ticket, volume}`. The web server currently exposes this only for Demo until a ticket-bound close confirmation is added.

The bridge must reject stale ticks, market-closed symbols, invalid volume steps, invalid stops, insufficient margin and duplicate client order IDs. Demo and Live connections must be separate terminal/account configurations. The bridge must fail closed when the requested mode does not match the logged-in terminal.
