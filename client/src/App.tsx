import { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import DirectTrading from "@/pages/DirectTrading";
import Home from "@/pages/Home";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch } from "wouter";
import Login from "@/pages/Login";
import { useAuth } from "@/_core/hooks/useAuth";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

// The backtest page carries the charting/stat stack; keep it out of the first paint.
const Backtest = lazy(() => import("@/pages/Backtest"));

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-2">
        <span className="num text-[11px] tracking-[0.3em] text-[var(--amber)]">
          XAU//TERM
        </span>
        <span className="label">memuat modul backtest…</span>
      </div>
    </div>
  );
}

function RequireAccount({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div
        className="flex min-h-screen items-center justify-center p-4"
        role="status"
      >
        Memeriksa sesi akun…
      </div>
    );
  }
  if (!user) return <Redirect to="/login?next=%2Flive" />;
  return <>{children}</>;
}

function Router() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Switch>
        <Route path="/">
          <Home />
        </Route>
        <Route path="/login" component={Login} />
        <Route path="/live">
          <RequireAccount>
            <DirectTrading />
          </RequireAccount>
        </Route>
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
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster
            theme="light"
            position="top-right"
            toastOptions={{
              style: {
                background: "var(--panel)",
                border: "2px solid var(--hair-strong)",
                borderRadius: "0px",
                fontFamily: "var(--font-mono)",
                fontSize: "12px",
                color: "var(--foreground)",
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
