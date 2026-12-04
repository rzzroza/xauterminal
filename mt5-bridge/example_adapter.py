"""Reference-only MT5 bridge adapter.

Run this on the machine that has a logged-in MetaTrader 5 terminal and the
MetaTrader5 Python package. Put this behind HTTPS/private networking and add
real authentication, request logging without secrets, and persistent
idempotency storage before production use.
"""
from __future__ import annotations

import os
import time
from typing import Any

import MetaTrader5 as mt5
from flask import Flask, jsonify, request

app = Flask(__name__)
TOKEN = os.environ["MT5_BRIDGE_TOKEN"]


def authorized() -> bool:
    return request.headers.get("Authorization") == f"Bearer {TOKEN}"


def mode_from_request() -> str:
    mode = request.args.get("mode") or (request.json or {}).get("mode")
    if mode not in {"demo", "live"}:
        raise ValueError("mode must be demo or live")
    return mode


def require_mt5() -> None:
    if not mt5.initialize():
        raise RuntimeError(f"initialize failed: {mt5.last_error()}")


@app.before_request
def guard() -> Any:
    if not authorized():
        return jsonify({"code": "UNAUTHORIZED", "message": "unauthorized"}), 401


@app.get("/v1/status")
def status():
    require_mt5()
    account = mt5.account_info()
    terminal = mt5.terminal_info()
    return jsonify({
        "connected": account is not None,
        "mode": mode_from_request(),
        "server": account.server if account else None,
        "accountLogin": str(account.login) if account else None,
        "tradeAllowed": bool(terminal.trade_allowed) if terminal else False,
        "lastTickAt": int(time.time() * 1000),
    })


@app.get("/v1/symbols")
def symbols():
    require_mt5()
    result = []
    for item in mt5.symbols_get() or []:
        if not any(term in item.name.upper() or term in (item.description or "").upper() for term in ("XAU", "GOLD", "BTC")):
            continue
        info = mt5.symbol_info(item.name)
        tick = mt5.symbol_info_tick(item.name)
        if not info:
            continue
        result.append({
            "symbol": item.name,
            "assetClass": "xau" if ("XAU" in item.name.upper() or "GOLD" in (item.description or "").upper()) else "btc",
            "description": item.description or "",
            "digits": info.digits,
            "contractSize": float(info.trade_contract_size or 0),
            "volumeMin": info.volume_min,
            "volumeMax": info.volume_max,
            "volumeStep": info.volume_step,
            "tickSize": info.trade_tick_size or info.point,
            "bid": tick.bid if tick else None,
            "ask": tick.ask if tick else None,
            "tradeAllowed": info.trade_mode != mt5.SYMBOL_TRADE_MODE_DISABLED,
        })
    return jsonify({"symbols": result})


# Implement /v1/account, /v1/positions and /v1/orders by mapping the official
# account_info, positions_get, order_check and order_send calls. Do not copy
# credentials into request bodies; select demo/live from isolated server config.


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "8787")))
