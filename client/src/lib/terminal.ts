import type { Side } from "./engine";

export type { Side };

export type Position = {
  id: string;
  side: Side;
  lots: number;
  entry: number;
  sl: number | null;
  tp: number | null;
  openedAt: number;
};

export type ClosedTrade = {
  id: string;
  side: Side;
  lots: number;
  entry: number;
  exit: number;
  sl: number | null;
  tp: number | null;
  openedAt: number;
  closedAt: number;
  pnl: number;
  reason: "MANUAL" | "SL" | "TP";
};

export type Account = {
  balance: number;
  initialBalance: number;
  leverage: number;
  positions: Position[];
  history: ClosedTrade[];
};

export const CONTRACT = 100; // oz per lot
export const DEFAULT_ACCOUNT: Account = {
  balance: 10000,
  initialBalance: 10000,
  leverage: 100,
  positions: [],
  history: [],
};

function finitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Runtime guard for local/remote JSON before it reaches account calculations. */
export function isAccount(value: unknown): value is Account {
  if (!value || typeof value !== "object") return false;
  const account = value as Partial<Account>;
  if (!finitePositive(account.balance) || !finitePositive(account.initialBalance) || !finitePositive(account.leverage)) return false;
  if (!Array.isArray(account.positions) || !Array.isArray(account.history)) return false;
  if (account.positions.length > 100 || account.history.length > 200) return false;
  return account.positions.every(pos => {
    if (!pos || typeof pos !== "object") return false;
    const p = pos as Position;
    return (
      typeof p.id === "string" && p.id.length > 0 &&
      (p.side === "buy" || p.side === "sell") &&
      finitePositive(p.lots) && p.lots <= 10 &&
      finitePositive(p.entry) &&
      (p.sl === null || finitePositive(p.sl)) &&
      (p.tp === null || finitePositive(p.tp)) &&
      Number.isFinite(p.openedAt)
    );
  }) && account.history.every(trade => {
    if (!trade || typeof trade !== "object") return false;
    const t = trade as ClosedTrade;
    return (
      typeof t.id === "string" && t.id.length > 0 &&
      (t.side === "buy" || t.side === "sell") &&
      finitePositive(t.lots) && t.lots <= 10 &&
      finitePositive(t.entry) && finitePositive(t.exit) && Number.isFinite(t.pnl) &&
      (t.reason === "MANUAL" || t.reason === "SL" || t.reason === "TP") &&
      Number.isFinite(t.openedAt) && Number.isFinite(t.closedAt)
    );
  });
}

export type Snapshot = {
  balance: number;
  equity: number;
  floating: number;
  margin: number;
  freeMargin: number;
  marginLevel: number | null;
  openLots: number;
  openCount: number;
  realized: number;
};

export function floatingPnl(pos: Position, price: number): number {
  const dir = pos.side === "buy" ? 1 : -1;
  return (price - pos.entry) * dir * pos.lots * CONTRACT;
}

export function positionMargin(pos: Position, price: number, leverage: number): number {
  return (pos.lots * CONTRACT * price) / Math.max(1, leverage);
}

/** `price` may be null while the feed is reconnecting — positions then mark at entry. */
export function snapshot(account: Account, price: number | null): Snapshot {
  const leverage = finitePositive(account.leverage) ? account.leverage : 1;
  const mark = (p: Position) => (finitePositive(price) ? price : p.entry);
  const floating = account.positions.reduce((s, p) => s + floatingPnl(p, mark(p)), 0);
  const margin = account.positions.reduce((s, p) => s + positionMargin(p, mark(p), leverage), 0);
  const equity = account.balance + floating;
  const realized = account.history.reduce((s, t) => s + t.pnl, 0);
  return {
    balance: account.balance,
    equity,
    floating,
    margin,
    freeMargin: equity - margin,
    marginLevel: margin > 0 ? (equity / margin) * 100 : null,
    openLots: account.positions.reduce((s, p) => s + p.lots, 0),
    openCount: account.positions.length,
    realized,
  };
}

const uid = () => Math.random().toString(36).slice(2, 10);

export type OpenRequest = {
  side: Side;
  lots: number;
  sl?: number | null;
  tp?: number | null;
  price: number;
};

export function openPosition(
  account: Account,
  req: OpenRequest
): { ok: true; account: Account; position: Position } | { ok: false; error: string } {
  if (req.side !== "buy" && req.side !== "sell") return { ok: false, error: "Sisi order tidak valid." };
  const lots = Math.round(req.lots * 100) / 100;
  if (!Number.isFinite(lots) || lots < 0.01 || lots > 10) return { ok: false, error: "Lot harus antara 0,01 dan 10,00." };
  const price = req.price;
  if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "Harga feed belum tersedia." };

  const sl = req.sl ?? null;
  const tp = req.tp ?? null;
  if (sl !== null) {
    if (req.side === "buy" && sl >= price) return { ok: false, error: "Stop loss harus di bawah harga entry untuk BUY." };
    if (req.side === "sell" && sl <= price) return { ok: false, error: "Stop loss harus di atas harga entry untuk SELL." };
  }
  if (tp !== null) {
    if (req.side === "buy" && tp <= price) return { ok: false, error: "Take profit harus di atas harga entry untuk BUY." };
    if (req.side === "sell" && tp >= price) return { ok: false, error: "Take profit harus di bawah harga entry untuk SELL." };
  }

  const marginNeeded = (lots * CONTRACT * price) / Math.max(1, account.leverage);
  const snap = snapshot(account, price);
  if (marginNeeded > snap.freeMargin) {
    return {
      ok: false,
      error: `Margin tidak cukup: butuh $${marginNeeded.toFixed(2)}, tersedia $${Math.max(0, snap.freeMargin).toFixed(2)}.`,
    };
  }

  const position: Position = { id: uid(), side: req.side, lots, entry: price, sl, tp, openedAt: Date.now() };
  return {
    ok: true,
    position,
    account: { ...account, positions: [position, ...account.positions] },
  };
}

export function closePosition(
  account: Account,
  id: string,
  lots: number | "all",
  price: number,
  reason: ClosedTrade["reason"] = "MANUAL"
): { ok: true; account: Account; closed: ClosedTrade | null } | { ok: false; error: string } {
  const pos = account.positions.find(p => p.id === id);
  if (!pos) return { ok: false, error: "Posisi tidak ditemukan." };
  if (!finitePositive(price)) return { ok: false, error: "Harga exit tidak valid." };
  const closeLots = lots === "all" ? pos.lots : Math.round(lots * 100) / 100;
  if (!Number.isFinite(closeLots) || closeLots < 0.01 || closeLots > pos.lots) {
    return { ok: false, error: "Volume penutupan harus antara 0,01 dan lot posisi." };
  }

  const dir = pos.side === "buy" ? 1 : -1;
  const pnl = (price - pos.entry) * dir * closeLots * CONTRACT;
  const remaining = Math.round((pos.lots - closeLots) * 100) / 100;

  const closed: ClosedTrade = {
    id: uid(),
    side: pos.side,
    lots: closeLots,
    entry: pos.entry,
    exit: price,
    sl: pos.sl,
    tp: pos.tp,
    openedAt: pos.openedAt,
    closedAt: Date.now(),
    pnl: Math.round(pnl * 100) / 100,
    reason,
  };

  const positions = account.positions
    .map(p => (p.id === id ? { ...p, lots: remaining } : p))
    .filter(p => p.lots >= 0.01);

  return {
    ok: true,
    closed,
    account: {
      ...account,
      balance: Math.round((account.balance + pnl) * 100) / 100,
      positions,
      history: [closed, ...account.history].slice(0, 200),
    },
  };
}

export function modifyPosition(account: Account, id: string, sl: number | null, tp: number | null, marketPrice?: number | null): Account {
  const pos = account.positions.find(p => p.id === id);
  if (!pos) return account;
  const mark = finitePositive(marketPrice) ? marketPrice : pos.entry;
  const validSl = sl === null || (finitePositive(sl) && (pos.side === "buy" ? sl < mark : sl > mark));
  const validTp = tp === null || (finitePositive(tp) && (pos.side === "buy" ? tp > mark : tp < mark));
  if (!validSl || !validTp) return account;
  return {
    ...account,
    positions: account.positions.map(p => (p.id === id ? { ...p, sl, tp } : p)),
  };
}

/** Auto-close positions whose SL/TP the live price has crossed. */
export function applyTriggers(account: Account, bid: number, ask: number): { account: Account; hits: ClosedTrade[] } {
  if (!finitePositive(bid) || !finitePositive(ask)) return { account, hits: [] };
  let next = account;
  const hits: ClosedTrade[] = [];
  for (const pos of [...account.positions]) {
    const exitPrice = pos.side === "buy" ? bid : ask;
    const slHit = pos.sl !== null && (pos.side === "buy" ? exitPrice <= pos.sl : exitPrice >= pos.sl);
    const tpHit = pos.tp !== null && (pos.side === "buy" ? exitPrice >= pos.tp : exitPrice <= pos.tp);
    if (!slHit && !tpHit) continue;
    // a gap past the level fills at the traded price, not at the level
    const fill = slHit
      ? pos.side === "buy"
        ? Math.min(exitPrice, pos.sl as number)
        : Math.max(exitPrice, pos.sl as number)
      : pos.side === "buy"
        ? Math.max(exitPrice, pos.tp as number)
        : Math.min(exitPrice, pos.tp as number);
    const result = closePosition(next, pos.id, "all", fill, slHit ? "SL" : "TP");
    if (result.ok) {
      next = result.account;
      if (result.closed) hits.push(result.closed);
    }
  }
  return { account: next, hits };
}

export function accountRiskPerPoint(lots: number): number {
  return lots * CONTRACT;
}
