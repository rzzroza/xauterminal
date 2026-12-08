import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sessionSigningSecret } from "./env";
import * as db from "../db";

const SCRYPT_N = 1 << 15;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const REGISTER_MAX_ATTEMPTS = 5;
const DUMMY_SALT = Buffer.from("xauterm-local-auth-dummy-salt", "utf8");

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
        maxmem: 64 * 1024 * 1024,
      },
      (error, key) => (error ? reject(error) : resolve(key))
    );
  });
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validateUsername(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  encoded: string | null
): Promise<boolean> {
  if (!encoded) {
    await deriveKey(password, DUMMY_SALT);
    return false;
  }
  const [scheme, n, r, p, saltHex, expectedHex] = encoded.split("$");
  if (
    scheme !== "scrypt" ||
    n !== String(SCRYPT_N) ||
    r !== String(SCRYPT_R) ||
    p !== String(SCRYPT_P) ||
    !saltHex ||
    !expectedHex ||
    !/^[a-f0-9]{32}$/.test(saltHex) ||
    !/^[a-f0-9]{128}$/.test(expectedHex)
  )
    return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = await deriveKey(password, Buffer.from(saltHex, "hex"));
  return timingSafeEqual(actual, expected);
}

function getRateLimitKey(scope: "login" | "register", ip: string): string {
  const secret = sessionSigningSecret();
  if (!secret) throw new Error("Session signing is unavailable");
  return createHmac("sha256", secret)
    .update(`${scope}:${ip}`)
    .digest("hex");
}

export function getClientIp(req: {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}): string {
  // Never trust client-supplied forwarding headers unless the deployment is
  // known to sit behind a proxy that overwrites them. Vercel does; self-hosted
  // installations must opt in with TRUST_PROXY=true.
  const forwarded =
    process.env.VERCEL === "1"
      ? req.headers["x-vercel-forwarded-for"]
      : process.env.TRUST_PROXY === "true"
        ? req.headers["x-forwarded-for"]
        : undefined;
  const candidate =
    typeof forwarded === "string"
      ? forwarded.split(",")[0]
      : Array.isArray(forwarded)
        ? forwarded[0]
        : req.socket?.remoteAddress;
  return (candidate ?? req.socket?.remoteAddress ?? "unknown")
    .trim()
    .slice(0, 128) || "unknown";
}

export async function enforceRateLimit(
  scope: "login" | "register",
  ip: string
): Promise<void> {
  const windowMs = scope === "login" ? LOGIN_WINDOW_MS : REGISTER_WINDOW_MS;
  const maxAttempts =
    scope === "login" ? LOGIN_MAX_ATTEMPTS : REGISTER_MAX_ATTEMPTS;
  const result = await db.consumeAuthAttempt(
    getRateLimitKey(scope, ip),
    windowMs
  );
  if (result.attempts > maxAttempts) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((result.windowStartedAt + windowMs - Date.now()) / 1000)
    );
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `Terlalu banyak percobaan. Coba lagi dalam ${retryAfterSeconds} detik.`,
    });
  }
}

export async function clearLoginRateLimit(ip: string): Promise<void> {
  await db.clearAuthAttempt(getRateLimitKey("login", ip));
}

export async function createLocalAccount(username: string, password: string) {
  const normalized = normalizeUsername(username);
  if (!validateUsername(normalized)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Username harus 3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.",
    });
  }
  if (password.length < 10 || password.length > 128) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Password harus terdiri dari 10–128 karakter.",
    });
  }
  const passwordHash = await hashPassword(password);
  try {
    const user = await db.createLocalUser({
      openId: `local_${randomUUID().replaceAll("-", "")}`,
      username: normalized,
      name: normalized,
      passwordHash,
      loginMethod: "local-password",
      lastSignedIn: new Date(),
      role: "user",
    });
    if (!user)
      throw new Error("Account record could not be read after creation");
    return user;
  } catch (error) {
    let cause: unknown = error;
    let duplicate = false;
    let databaseCode: string | undefined;
    const visited = new Set<unknown>();
    while (cause && typeof cause === "object" && !visited.has(cause)) {
      visited.add(cause);
      const record = cause as {
        code?: unknown;
        errno?: unknown;
        cause?: unknown;
      };
      if (typeof record.code === "string") databaseCode ??= record.code;
      if (record.code === "ER_DUP_ENTRY" || Number(record.errno) === 1062) {
        duplicate = true;
        break;
      }
      cause = record.cause;
    }
    if (duplicate) {
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "Username sudah terdaftar. Pilih Masuk untuk memakai akun ini.",
      });
    }
    console.error("[Auth] Local account registration failed", {
      code: databaseCode ?? "unknown",
    });
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message:
        "Pendaftaran belum berhasil karena gangguan penyimpanan. Coba lagi nanti atau pilih Masuk jika akun sudah pernah dibuat.",
    });
  }
}
