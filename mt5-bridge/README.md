# MT5 Bridge Setup

`/live` now requires a running bridge connected to a logged-in MetaTrader 5 terminal. The web app does not contain a broker password and cannot discover a broker server from an empty environment.

1. Install MetaTrader 5 on the execution host, log in to the broker's Demo account first, enable Algo Trading, and verify XAU/BTC symbols are visible in Market Watch.
2. Install Python and the broker-compatible `MetaTrader5` package on the same host. Start an adapter implementing [bridge_contract.md](./bridge_contract.md).
3. Put the adapter behind private networking or HTTPS. Set `MT5_BRIDGE_URL` and a random `MT5_BRIDGE_TOKEN` only in the server environment.
4. Start XAU//TERM and open `/live`. Authenticate to the app, choose `Demo`, and confirm discovery shows the broker's exact symbols and live bid/ask. A zero-volume or fake test is not substituted for a broker-side verification.
5. Verify account, positions and one minimal Demo order lifecycle. Reconcile the result in the MT5 terminal.
6. Only then configure a separate Live terminal/account. Live orders require an explicit in-app payload confirmation and a one-use 90-second server nonce.

The included `example_adapter.py` is a reference skeleton, not a production deployment. Add persistent idempotency storage, TLS/authentication, structured audit logs without secrets, process supervision, clock synchronization, firewall rules and a kill switch before using real funds.

Reference: https://www.mql5.com/en/docs/python_metatrader5
