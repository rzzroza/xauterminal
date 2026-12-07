import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { COOKIE_NAME } from "../shared/const";

const {
  createLocalUser,
  consumeAuthAttempt,
  clearAuthAttempt,
  getUserByUsername,
  upsertUser,
  createSessionToken,
} = vi.hoisted(() => ({
  createLocalUser: vi.fn(),
  consumeAuthAttempt: vi.fn(),
  clearAuthAttempt: vi.fn(),
  getUserByUsername: vi.fn(),
  upsertUser: vi.fn(),
  createSessionToken: vi.fn(),
}));

vi.mock("./db", async importOriginal => {
  const actual = await importOriginal<typeof import("./db")>();
  return {
    ...actual,
    createLocalUser,
    consumeAuthAttempt,
    clearAuthAttempt,
    getUserByUsername,
    upsertUser,
  };
});

vi.mock("./_core/sdk", () => ({
  sdk: { createSessionToken },
}));

function createContext(): {
  ctx: TrpcContext;
  cookies: Array<{
    name: string;
    value: string;
    options: Record<string, unknown>;
  }>;
} {
  const cookies: Array<{
    name: string;
    value: string;
    options: Record<string, unknown>;
  }> = [];
  const ctx: TrpcContext = {
    user: null,
    req: {
      protocol: "https",
      headers: { "x-vercel-forwarded-for": "203.0.113.10" },
      socket: { remoteAddress: "203.0.113.10" },
    } as TrpcContext["req"],
    res: {
      cookie: (
        name: string,
        value: string,
        options: Record<string, unknown>
      ) => {
        cookies.push({ name, value, options });
        return ctx.res;
      },
    } as TrpcContext["res"],
  };
  return { ctx, cookies };
}

const storedUser = {
  id: 7,
  openId: "local_internal_id",
  username: "andi.roza",
  passwordHash: "scrypt$redacted-test-hash",
  name: "andi.roza",
  email: null,
  loginMethod: "local-password",
  role: "user" as const,
  sessionVersion: 0,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  lastSignedIn: new Date("2026-01-01T00:00:00Z"),
};

beforeEach(() => {
  vi.stubEnv("MANUS_JWT_SECRET", "test-only-session-signing-secret");
  createLocalUser.mockReset();
  consumeAuthAttempt
    .mockReset()
    .mockResolvedValue({ attempts: 1, windowStartedAt: Date.now() });
  clearAuthAttempt.mockReset().mockResolvedValue(undefined);
  getUserByUsername.mockReset();
  upsertUser.mockReset().mockResolvedValue(undefined);
  createSessionToken.mockReset().mockResolvedValue("test-session-cookie");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("auth local", () => {
  it("registers a local account and returns only success while setting an HTTP-only session cookie", async () => {
    createLocalUser.mockImplementation(
      async (input: Record<string, unknown>) => ({
        ...storedUser,
        ...input,
      })
    );
    const { ctx, cookies } = createContext();
    const result = await appRouter.createCaller(ctx).auth.register({
      username: "Andi.Roza",
      password: "a-long-test-password",
    });

    expect(result).toEqual({ success: true });
    expect(createLocalUser).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "andi.roza",
        loginMethod: "local-password",
        role: "user",
        passwordHash: expect.stringMatching(/^scrypt\$/),
      })
    );
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatchObject({
      name: COOKIE_NAME,
      value: "test-session-cookie",
      options: { httpOnly: true, secure: true, sameSite: "none" },
    });
  });

  it("turns a wrapped duplicate-key error into a safe username message", async () => {
    createLocalUser.mockRejectedValue({
      message: "Failed query: insert into users params: sensitive-hash",
      cause: { code: "ER_DUP_ENTRY", errno: 1062 },
    });
    const { ctx, cookies } = createContext();

    await expect(
      appRouter.createCaller(ctx).auth.register({
        username: "Andi.Roza",
        password: "a-long-test-password",
      })
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Username sudah terdaftar. Pilih Masuk untuk memakai akun ini.",
    });
    expect(cookies).toHaveLength(0);
  });

  it("hides raw database errors and parameters from registration responses", async () => {
    const secret = "database-hash-that-must-not-leak";
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    createLocalUser.mockRejectedValue({
      message: `Failed query: insert into users params: ${secret}`,
      cause: { code: "ECONNRESET" },
    });
    const { ctx, cookies } = createContext();

    await expect(
      appRouter.createCaller(ctx).auth.register({
        username: "Andi.Roza",
        password: "a-long-test-password",
      })
    ).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message:
        "Pendaftaran belum berhasil karena gangguan penyimpanan. Coba lagi nanti atau pilih Masuk jika akun sudah pernah dibuat.",
    });
    expect(log).toHaveBeenCalledWith(
      "[Auth] Local account registration failed",
      {
        code: "ECONNRESET",
      }
    );
    expect(log.mock.calls.flat().join(" ")).not.toContain(secret);
    expect(cookies).toHaveLength(0);
    log.mockRestore();
  });

  it("logs in with a valid password, tracks the session version, and clears the throttle bucket", async () => {
    const { hashPassword } = await import("./_core/localAuth");
    getUserByUsername.mockResolvedValue({
      ...storedUser,
      passwordHash: await hashPassword("a-long-test-password"),
    });
    const { ctx, cookies } = createContext();
    const result = await appRouter.createCaller(ctx).auth.login({
      username: "ANDI.ROZA",
      password: "a-long-test-password",
    });

    expect(result).toEqual({ success: true });
    expect(getUserByUsername).toHaveBeenCalledWith("andi.roza");
    expect(clearAuthAttempt).toHaveBeenCalledOnce();
    expect(upsertUser).toHaveBeenCalledWith({
      openId: storedUser.openId,
      lastSignedIn: expect.any(Date),
    });
    expect(createSessionToken).toHaveBeenCalledWith(
      storedUser.openId,
      expect.objectContaining({ sessionVersion: storedUser.sessionVersion })
    );
    expect(cookies[0]?.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "none",
    });
  });

  it("uses a generic unauthorized error for wrong credentials and does not set a cookie", async () => {
    getUserByUsername.mockResolvedValue(storedUser);
    const { ctx, cookies } = createContext();

    await expect(
      appRouter.createCaller(ctx).auth.login({
        username: "andi.roza",
        password: "incorrect-password",
      })
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "Username atau password tidak cocok.",
    });
    expect(cookies).toHaveLength(0);
    expect(clearAuthAttempt).not.toHaveBeenCalled();
  });

  it("rejects further attempts after the persistent rate limit is exceeded", async () => {
    consumeAuthAttempt.mockResolvedValue({
      attempts: 11,
      windowStartedAt: Date.now(),
    });
    const { ctx, cookies } = createContext();

    await expect(
      appRouter.createCaller(ctx).auth.login({
        username: "andi.roza",
        password: "incorrect-password",
      })
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(getUserByUsername).not.toHaveBeenCalled();
    expect(cookies).toHaveLength(0);
  });

  it("does not expose password data or the internal openId from auth.me", async () => {
    const { ctx } = createContext();
    ctx.user = storedUser;
    const result = await appRouter.createCaller(ctx).auth.me();

    expect(result).toEqual({
      id: storedUser.id,
      username: storedUser.username,
      name: storedUser.name,
      email: storedUser.email,
      loginMethod: storedUser.loginMethod,
      role: storedUser.role,
    });
    expect(result).not.toHaveProperty("openId");
    expect(result).not.toHaveProperty("passwordHash");
  });
});
