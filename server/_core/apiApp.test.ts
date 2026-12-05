import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiApp } from "./apiApp";

let server: Server | undefined;
const nativeFetch = globalThis.fetch;

async function startApp() {
  const app = await createApiApp();
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  return `http://127.0.0.1:${address.port}`;
}

function trpcInput(input: unknown) {
  return encodeURIComponent(JSON.stringify({ 0: { json: input } }));
}

afterEach(async () => {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) =>
      server!.close(error => (error ? reject(error) : resolve()))
    );
  }
  server = undefined;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Vercel API startup resilience", () => {
  it("keeps public market and health routes available when production config is incomplete", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MANUS_PROJECT_ID", "");
    vi.stubEnv("MANUS_OAUTH_API_URL", "");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("MANUS_JWT_SECRET", "");

    const origin = await startApp();
    let failProvider = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        if (url.startsWith(origin)) return nativeFetch(input, init);
        if (!failProvider && url.includes("api.gold-api.com/price/XAU")) {
          return new Response(
            JSON.stringify({
              price: 2655,
              updatedAt: new Date().toISOString(),
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (
          !failProvider &&
          url.includes("/api/v3/ticker/24hr?symbol=PAXGUSDT")
        ) {
          return new Response(
            JSON.stringify({
              lastPrice: "2650",
              bidPrice: "2649.9",
              askPrice: "2650.1",
              openPrice: "2640",
              highPrice: "2660",
              lowPrice: "2630",
              volume: "12",
              closeTime: Date.now(),
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("A server error occurred", {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      })
    );

    const health = await nativeFetch(`${origin}/api/health`);
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toEqual({ status: "ok" });

    const ready = await nativeFetch(`${origin}/api/ready`);
    expect(ready.status).toBe(503);
    await expect(ready.json()).resolves.toMatchObject({
      status: "not_ready",
      reason: "configuration",
    });

    const quote = await nativeFetch(
      `${origin}/api/trpc/market.quote?batch=1&input=${trpcInput(null)}`
    );
    expect(quote.status).toBe(200);
    expect(quote.headers.get("content-type")).toContain("application/json");
    const quoteBody = await quote.json();
    expect(quoteBody[0]?.result?.data?.json?.source).toBe("live");

    failProvider = true;
    const candles = await nativeFetch(
      `${origin}/api/trpc/market.candles?batch=1&input=${trpcInput({ interval: "1m", limit: 60 })}`
    );
    expect(candles.status).toBe(500);
    expect(candles.headers.get("content-type")).toContain("application/json");
    const candlesBody = await candles.json();
    expect(candlesBody[0]?.error?.json?.message).toBe(
      "Market provider returned a non-JSON response"
    );
  });
});
