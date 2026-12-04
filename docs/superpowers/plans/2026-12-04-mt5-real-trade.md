# MT5 Real Trade Integration Implementation Plan

> **For agentic workers:** Native execution in the current session. Backtest remains available and is never used as an order-execution fallback.

**Goal:** Mengganti simulator pada `/live` dengan adapter MetaTrader 5 yang hanya mengirim order melalui bridge MT5 terautentikasi, sambil mempertahankan `/backtest` sebagai mesin riset terpisah.

**Architecture:** Browser berbicara ke tRPC server. Server berbicara ke MT5 bridge melalui HTTPS/internal HTTP dengan token server-side. Bridge melakukan discovery server/account/symbols dari terminal MT5 sehingga suffix broker seperti `XAUUSDm` dan `BTCUSDm` tidak di-hardcode. Jika bridge tidak tersedia atau mode Live belum dikonfirmasi, UI read-only dan tidak pernah membuat simulated order.

**Tech Stack:** React/TypeScript, Express/tRPC, Zod, Drizzle/MySQL existing stack, MT5 bridge contract, MetaTrader 5 Python/MQL5 adapter documentation.

**Spec:** User request: live trading untuk XAU dan BTC, demo/live account, backtest tetap ada.

## Global Constraints

- `/backtest` dan engine strategi tetap dipertahankan.
- Tidak boleh ada fake fill, fake balance, atau fallback simulated order pada `/live`.
- Mode Demo menjadi default; mode Live selalu memerlukan confirmation gate di server.
- Symbol XAU/BTC ditemukan dari terminal broker; client tidak mengasumsikan `XAUUSD`/`BTCUSD` tanpa discovery.
- API keys, account password, bridge token, dan private key tidak boleh masuk client bundle, database JSON, README, atau chat.
- Order live pertama membutuhkan konfirmasi eksplisit atas mode, symbol, side, lot, price guard, SL/TP, dan estimated notional.
- Order placement harus idempotent dengan client order ID dan audit log tanpa secret.

## Review Focus

- Bridge down/timeout: live UI read-only, tidak ada fallback simulator.
- Demo/live confusion: server menolak order live tanpa confirmation nonce yang belum kedaluwarsa.
- Symbol mismatch: hanya symbol hasil discovery yang boleh dipilih dan order ditolak bila market closed/disabled.
- Duplicate submit/retry: client order ID idempotent dan status order dapat direkonsiliasi.
- Broker constraints: lot step/min/max, tick size, margin, SL/TP distance, market hours, dan price drift divalidasi server-side.

### Task 1: MT5 bridge contract and server adapter

**Files:**
- Create: `server/mt5.ts`
- Create: `server/mt5.test.ts`
- Modify: `server/_core/env.ts`, `server/routers.ts`, `.env.example`

**Interfaces:**
- `getMt5Status(mode): Promise<BridgeStatus>`
- `discoverMt5Symbols(): Promise<BrokerSymbol[]>`
- `getMt5Account(mode): Promise<BrokerAccount>`
- `placeMt5Order(request): Promise<BrokerOrder>`
- `closeMt5Position(request): Promise<BrokerOrder>`
- `confirmLiveOrder(request): Promise<LiveConfirmation>`

Implement deadline, token header, generic sanitized errors, Zod request/response schemas, symbol/lot/price validation, and idempotency key forwarding. Add tests for timeout, invalid symbol, demo order, live confirmation expiry, and duplicate client order ID.

### Task 2: tRPC real-trading procedures

**Files:**
- Modify: `server/routers.ts`
- Create: `server/real-trade.test.ts`

Add `trading.status`, `trading.symbols`, `trading.account`, `trading.positions`, `trading.confirmLive`, `trading.placeOrder`, `trading.closePosition`. All procedures require authenticated user or explicitly configured private deployment; no public clientId ownership for real orders. Demo/live mode is explicit in every mutation.

### Task 3: Replace `/live` simulator UI with broker UI

**Files:**
- Modify: `client/src/pages/LiveTrading.tsx`
- Create: `client/src/hooks/useTradingAccount.ts`
- Create: `client/src/lib/trading.ts`

Remove calls to local `openPosition`, `closePosition`, `applyTriggers`, and simulated balance mutations from the live page. Keep chart/feed display, but use broker quote/account/positions. Add connection status, discovered symbol selector, Demo/Live segmented control, broker constraints, order preview, confirmation modal, pending/fill/rejected states, and stale quote/price drift guards.

### Task 4: Bridge implementation and operational docs

**Files:**
- Create: `mt5-bridge/README.md`
- Create: `mt5-bridge/bridge_contract.md`
- Create: `mt5-bridge/example_adapter.py`
- Modify: `README.md`

Document terminal setup, broker login, Algo Trading, demo/live separation, firewall, HTTPS, environment secrets, symbol discovery, kill switch, and dry-run verification. Provide adapter skeleton that maps MetaTrader 5 `account_info`, `symbol_info`, `symbol_info_tick`, `order_check`, `order_send`, `positions_get`, and history endpoints to the contract.

### Task 5: Verification and safety gate

Run:

```bash
pnpm check
pnpm test -- --run
pnpm build
npx tsx scripts/check-engine.ts
```

Also run bridge contract tests with mocked responses. Confirm `/live` never mutates local simulated account state, `/backtest` still runs, Live orders cannot be called without auth/confirmation, and repository contains no credentials. Only after all checks pass commit and push.
