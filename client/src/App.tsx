import { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import DirectTrading from "@/pages/DirectTrading";
import Home from "@/pages/Home";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

// The backtest page carries the charting/stat stack; keep it out of the first paint.
const Backtest = lazy(() => import("@/pages/Backtest"));

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--ink)]">
      <div className="flex flex-col items-center gap-2">
        <span className="num text-[11px] tracking-[0.3em] text-[var(--amber)]">
          XAU//TERM
        </span>
        <span className="label">memuat modul backtest…</span>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Switch>
        <Route path="/">
          <Home />
        </Route>
        <Route path="/live" component={DirectTrading} />
        <Route path="/direct">
          <Redirect to="/live" />
        </Route>
        <Route path="/backtest" component={Backtest} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster
            theme="dark"
            position="top-right"
            toastOptions={{
              style: {
                background: "#0C0E0F",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: "2px",
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: "12px",
                color: "#E8E6E3",
              },
            }}
          />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
