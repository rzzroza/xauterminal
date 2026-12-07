import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";

function destinationFromSearch() {
  const value = new URLSearchParams(window.location.search).get("next");
  return value === "/backtest" ? value : "/live";
}

export default function Login() {
  const { user, loading: checkingSession } = useAuth();
  const utils = trpc.useUtils();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const finishAuth = async () => {
    try {
      await utils.auth.me.invalidate();
      const session = await utils.auth.me.fetch();
      if (!session) {
        setError(
          "Login diterima, tetapi sesi belum terbaca. Pastikan cookie situs diizinkan, lalu coba lagi di browser utama."
        );
        return;
      }
      window.location.replace(destinationFromSearch());
    } catch {
      setError(
        "Login diterima, tetapi sesi belum terbaca. Muat ulang halaman ini dan coba lagi di browser utama."
      );
    }
  };
  const login = trpc.auth.login.useMutation({
    onSuccess: finishAuth,
    onError: err => setError(err.message),
  });
  const register = trpc.auth.register.useMutation({
    onSuccess: finishAuth,
    onError: err => setError(err.message),
  });
  const busy = login.isPending || register.isPending;

  useEffect(() => {
    if (user) window.location.replace(destinationFromSearch());
  }, [user]);

  if (checkingSession || user) {
    return (
      <main
        className="flex min-h-screen items-center justify-center p-4"
        aria-live="polite"
      >
        <p className="num text-sm text-[var(--muted-foreground)]">
          Memeriksa sesi akun…
        </p>
      </main>
    );
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (mode === "register") {
      if (password !== confirmation) {
        setError("Konfirmasi password belum sama.");
        return;
      }
      register.mutate({ username, password });
    } else {
      login.mutate({ username, password });
    }
  };

  return (
    <main className="min-h-screen px-3 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,410px)] lg:items-center">
        <section className="panel p-5 sm:p-8">
          <Link
            href="/"
            className="wordmark-display inline-block text-[var(--foreground)]"
          >
            XAU<span className="text-[var(--amber)]">//</span>TERM
          </Link>
          <p className="label mt-8 text-[var(--amber)]">AKUN PENGGUNA</p>
          <h1 className="display mt-3 text-[clamp(16px,2.5vw,24px)] leading-relaxed text-[var(--foreground)]">
            {mode === "login" ? "Masuk ke workspace" : "Buat akun lokal"}
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--muted-foreground)]">
            Gunakan akun XAU//TERM untuk membuka workspace Auto-trade. Login
            tidak mengubah izin eksekusi Live yang dikendalikan server.
          </p>

          <div
            className="mt-6 inline-flex border-2 border-[var(--hair-strong)]"
            aria-label="Pilihan autentikasi"
          >
            <button
              type="button"
              aria-pressed={mode === "login"}
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`min-h-11 px-4 text-xs font-bold ${mode === "login" ? "bg-[var(--mustard)] text-[var(--ink)]" : "bg-[var(--panel)] text-[var(--foreground)] hover:bg-[var(--panel-2)]"}`}
            >
              Masuk
            </button>
            <button
              type="button"
              aria-pressed={mode === "register"}
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`min-h-11 border-l-2 border-[var(--hair-strong)] px-4 text-xs font-bold ${mode === "register" ? "bg-[var(--mustard)] text-[var(--ink)]" : "bg-[var(--panel)] text-[var(--foreground)] hover:bg-[var(--panel-2)]"}`}
            >
              Daftar
            </button>
          </div>

          <form className="mt-5 grid gap-4" onSubmit={submit}>
            <div>
              <label
                htmlFor="username"
                className="label mb-2 block text-[var(--foreground)]"
              >
                Username
              </label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                minLength={mode === "register" ? 3 : 1}
                maxLength={32}
                pattern={
                  mode === "register"
                    ? "[A-Za-z0-9][A-Za-z0-9._-]{2,31}"
                    : undefined
                }
                title="3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung"
                className="field"
                value={username}
                onChange={event => setUsername(event.target.value)}
              />
              {mode === "register" && (
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                  3–32 karakter. Huruf besar dan kecil dianggap sama.
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="password"
                className="label mb-2 block text-[var(--foreground)]"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                required
                minLength={mode === "register" ? 10 : 1}
                maxLength={128}
                className="field"
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
              {mode === "register" && (
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                  Gunakan sedikitnya 10 karakter. Pemulihan password otomatis
                  belum tersedia.
                </p>
              )}
              <button
                type="button"
                className="mt-2 min-h-11 px-1 text-xs text-[var(--amber)] underline underline-offset-2"
                aria-pressed={showPassword}
                onClick={() => setShowPassword(value => !value)}
              >
                {showPassword ? "Sembunyikan password" : "Tampilkan password"}
              </button>
            </div>
            {mode === "register" && (
              <div>
                <label
                  htmlFor="password-confirm"
                  className="label mb-2 block text-[var(--foreground)]"
                >
                  Ulangi password
                </label>
                <input
                  id="password-confirm"
                  name="password-confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={10}
                  maxLength={128}
                  className="field"
                  value={confirmation}
                  onChange={event => setConfirmation(event.target.value)}
                />
              </div>
            )}
            {error && (
              <p
                role="alert"
                className="border-2 border-[var(--down)] bg-[var(--down-soft)] p-3 text-sm leading-relaxed text-[var(--down)]"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              className="btn-amber w-full px-4"
              disabled={busy}
            >
              {busy ? "Memproses…" : mode === "login" ? "Masuk" : "Buat akun"}
            </button>
          </form>
          <p className="mt-5 border-t border-[var(--hair)] pt-4 text-xs leading-relaxed text-[var(--muted-foreground)]">
            Jangan gunakan password yang sama dengan akun lain. Kredensial API
            MEXC tidak dimasukkan di halaman ini.
          </p>
        </section>

        <aside className="grid gap-3">
          <section className="panel p-4 sm:p-5">
            <h2 className="label text-[var(--foreground)]">
              Status akses Live
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted-foreground)]">
              Akun ini memberikan akses pengguna, bukan izin untuk mengirim
              order. Eksekusi nyata tetap mengikuti pengaman server.
            </p>
          </section>
          <Link
            href="/"
            className="btn-ghost flex min-h-11 items-center justify-center px-4 text-xs"
          >
            Kembali ke dashboard
          </Link>
        </aside>
      </div>
    </main>
  );
}
