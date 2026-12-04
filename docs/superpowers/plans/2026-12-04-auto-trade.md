# Auto-Trade from Backtest Strategy Implementation Plan

> **For agentic workers:** Native execution in the current session. The user wants the selected backtest strategy to run automatically through MT5, with Demo default and explicit Live guard.

**Goal:** Memungkinkan user memilih strategi dan parameter yang sudah diuji di `/backtest`, memasangnya ke `/live`, lalu menjalankan auto-trade server-side melalui MT5 tanpa browser tetap terbuka.

**Architecture:** Extract pure signal generation from the browser engine into a shared module used by both backtest and auto-trade. A server worker polls broker candles/quotes from the MT5 bridge only on closed-candle boundaries, deduplicates signals, validates broker constraints and risk, then calls the existing protected MT5 order path. Auto-trade configuration, status, last signal, and kill switch are persisted server-side and isolated by user/mode/symbol/timeframe.

**Non-negotiable constraints:**

- Demo is the default; Live requires explicit configuration and confirmation.
- No public-data quote may trigger a broker order.
- No duplicate signal/order after restart or retry; use deterministic signal key and broker/client idempotency.
- One selected strategy configuration must produce the same signal semantics in backtest and live.
- Auto-trade stops on stale bridge, account/server mismatch, market closed, invalid broker metadata, margin failure, daily loss limit, or repeated order rejection.
- `/backtest` stays intact.

## Task 1: Shared strategy signal module

Extract `buildSignals` from `client/src/lib/engine.ts` into a shared pure module, preserving all five strategies and parameter validation. Export a function such as `buildStrategySignals(candles, config)` and a latest-signal helper. Backtest imports the shared function; server worker imports the same module. Add parity tests with deterministic candles and tests proving no signal is generated from an unclosed candle.

## Task 2: Broker candle and quote contract

Extend the bridge contract and `server/mt5.ts` with broker-only `getMt5Quote` and `getMt5Candles`. Add timeframe mapping, response validation, candle ordering/duplicate checks, stale quote checks, broker server time, contract size and tick value metadata. Update the reference adapter contract/docs. Public reference feed remains display-only.

## Task 3: Auto-trade persistence and server worker

Add a database-backed auto-trade configuration/status model containing user, mode, symbol, timeframe, strategy, params, risk limits, enabled flag, last processed candle, last signal key, last order ID, error/status, and timestamps. Implement a single-process worker with a guarded interval and DB lease so multiple app instances cannot place duplicate orders. Reconcile existing broker positions before enabling a configuration.

The worker must evaluate only completed broker candles, enforce one position per configuration unless explicitly configured otherwise, calculate volume from broker equity/risk percentage and stop distance, round to broker volume step, validate SL/TP direction and minimum distance, and call MT5 `order_check`/`order_send` through the bridge. Add daily loss, max positions, max spread, max quote age, and max consecutive rejection limits.

## Task 4: API and UI flow

Add protected tRPC procedures: `autoTrade.preview`, `autoTrade.startDemo`, `autoTrade.confirmLive`, `autoTrade.startLive`, `autoTrade.stop`, `autoTrade.status`, and `autoTrade.history`. Add a Backtest action to apply the exact current strategy/timeframe/params to `/live`. Add `/live` controls for symbol, Demo/Live, strategy, params, risk limits, preview, start, pause, stop, and emergency disable. Show the exact config, broker account/server, signal age, last order, and failure reason. Live start must require server nonce bound to the full configuration and expiry.

## Task 5: Tests and operational docs

Test strategy parity, candle-close gating, broker symbol suffixes, stale quote/candle rejection, risk volume rounding, duplicate signal after restart, Demo/Live isolation, bridge unavailable/reconnect, daily loss stop, live confirmation binding, and kill switch. Update README with auto-trade setup, lifecycle, risk controls, and the fact that the browser can be closed after the server worker is running.

Verification:

```bash
pnpm check
pnpm test -- --run
pnpm build
npx tsx scripts/check-engine.ts
pnpm exec drizzle-kit check
```

Do not claim auto-trade is live until a Demo strategy start, one broker-side Demo signal/order lifecycle, restart/reconciliation, and stop/kill-switch verification have succeeded.
