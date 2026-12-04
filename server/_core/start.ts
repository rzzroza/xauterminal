import "dotenv/config";
import { createServer } from "http";
import { createApp } from "./index";
import { startAutoTradeWorker } from "../autoTrade";
import { ENV } from "./env";

async function startServer() {
  const server = createServer();
  const app = await createApp(server);
  server.on("request", app);
  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => {
    console.log(`Server listening on port ${port}`);
    const persistentRuntime = process.env.AUTO_TRADE_PERSISTENT_RUNTIME === "true";
    if (ENV.autoTradeWorkerEnabled && persistentRuntime && ENV.mt5BridgeUrl) {
      console.log(`Auto-trade worker enabled; poll=${ENV.autoTradePollMs}ms`);
      startAutoTradeWorker();
    } else if (ENV.autoTradeWorkerEnabled) {
      console.warn("Auto-trade worker tidak dimulai: butuh AUTO_TRADE_PERSISTENT_RUNTIME=true dan MT5_BRIDGE_URL.");
    }
  });
}

startServer().catch(error => { console.error(error); process.exit(1); });
