import { useCallback, useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useClientId } from "./useMarket";
import {
  applyTriggers,
  closePosition,
  DEFAULT_ACCOUNT,
  isAccount,
  modifyPosition,
  openPosition,
  type Account,
  type ClosedTrade,
  type OpenRequest,
} from "@/lib/terminal";

const LS_KEY = "xauterm.account.v1";

type LocalBlob = { state: Account; savedAt: number };

function readLocal(): LocalBlob | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalBlob;
    if (!parsed?.state || !isAccount(parsed.state) || !Number.isFinite(parsed.savedAt)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function useTerminalAccount(bid: number | null, ask: number | null, marketFresh = true) {
  const clientId = useClientId();
  const [account, setAccountState] = useState<Account>(() => readLocal()?.state ?? DEFAULT_ACCOUNT);
  const accountRef = useRef<Account>(account);
  const [savedAt, setSavedAt] = useState<number | null>(() => readLocal()?.savedAt ?? null);
  const [lastHit, setLastHit] = useState<ClosedTrade | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const skipSave = useRef(true);
  const pendingSave = useRef<{ at: number; state: Account } | null>(null);
  const saveBusy = useRef(false);
  const flushSaveRef = useRef<() => void>(() => undefined);

  /** Single commit path keeps state and the synchronous ref in lock-step. */
  const commit = useCallback((next: Account) => {
    accountRef.current = next;
    setAccountState(next);
  }, []);

  const remote = trpc.terminal.load.useQuery(
    { clientId },
    { refetchOnWindowFocus: false, retry: 1, staleTime: Infinity }
  );
  const saveMutation = trpc.terminal.save.useMutation();
  const flushSave = useCallback(() => {
    if (saveBusy.current || !pendingSave.current) return;
    const next = pendingSave.current;
    pendingSave.current = null;
    saveBusy.current = true;
    saveMutation.mutate(
      { clientId, state: JSON.stringify(next.state) },
      {
        onSuccess: () => {
          saveBusy.current = false;
          if (!pendingSave.current || pendingSave.current.at <= next.at) setSavedAt(next.at);
          flushSaveRef.current();
        },
        onError: () => {
          saveBusy.current = false;
          flushSaveRef.current();
        },
      }
    );
  }, [clientId, saveMutation]);
  flushSaveRef.current = flushSave;

  // hydrate from the vault once, preferring the freshest copy
  useEffect(() => {
    if (hydrated || !remote.isFetched) return;
    const local = readLocal();
    const remoteState = isAccount(remote.data?.state) ? remote.data.state : undefined;
    const remoteAt = remote.data?.updatedAt ?? 0;
    // MySQL timestamps have second precision — treat the same second as remote-newer.
    if (remoteState && typeof remoteState.balance === "number" && (!local || remoteAt + 999 >= local.savedAt)) {
      commit(remoteState);
      setSavedAt(remoteAt);
      try {
        localStorage.setItem(LS_KEY, JSON.stringify({ state: remoteState, savedAt: remoteAt }));
      } catch {
        /* storage blocked */
      }
    }
    setHydrated(true);
    skipSave.current = true;
  }, [remote.isFetched, remote.data, hydrated, commit]);

  // persist (debounced) to the vault + local cache
  useEffect(() => {
    if (!hydrated) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    const at = Date.now();
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ state: account, savedAt: at }));
    } catch {
      /* ignore */
    }
    pendingSave.current = { at, state: account };
    const timer = setTimeout(flushSave, 700);
    return () => clearTimeout(timer);
  }, [account, hydrated, clientId, flushSave]);

  // stop-loss / take-profit execution against the live price
  useEffect(() => {
    if (!marketFresh || bid === null || ask === null) return;
    const current = accountRef.current;
    if (current.positions.length === 0) return;
    const result = applyTriggers(current, bid, ask);
    if (result.hits.length) {
      commit(result.account);
      setLastHit(result.hits[result.hits.length - 1]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bid, ask, commit, marketFresh]);

  const open = useCallback(
    (req: OpenRequest) => {
      const res = openPosition(accountRef.current, req);
      if (!res.ok) return { ok: false as const, error: res.error };
      commit(res.account);
      return { ok: true as const };
    },
    [commit]
  );

  const close = useCallback(
    (id: string, lots: number | "all", price: number) => {
      const res = closePosition(accountRef.current, id, lots, price, "MANUAL");
      if (!res.ok) return { ok: false as const, error: res.error };
      commit(res.account);
      return { ok: true as const, closed: res.closed };
    },
    [commit]
  );

  const modify = useCallback(
    (id: string, sl: number | null, tp: number | null) => {
      commit(modifyPosition(accountRef.current, id, sl, tp, bid !== null && ask !== null ? (bid + ask) / 2 : null));
    },
    [ask, bid, commit]
  );

  const reset = useCallback(
    (balance = DEFAULT_ACCOUNT.balance) => {
      commit({ ...DEFAULT_ACCOUNT, balance, initialBalance: balance });
    },
    [commit]
  );

  return {
    account,
    savedAt,
    hydrated,
    lastHit,
    clearLastHit: () => setLastHit(null),
    open,
    close,
    modify,
    reset,
    saving: saveMutation.isPending,
    vaultError: remote.isError || saveMutation.isError,
  };
}
