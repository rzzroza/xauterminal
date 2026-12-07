import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { executeMock, createPoolMock } = vi.hoisted(() => ({
  executeMock: vi.fn(),
  createPoolMock: vi.fn(() => ({
    query: vi.fn(),
    execute: vi.fn(),
  })),
}));

vi.mock("drizzle-orm/mysql2", () => ({
  drizzle: () => ({ execute: executeMock }),
}));

vi.mock("mysql2/promise", () => ({
  default: { createPool: createPoolMock },
}));

async function loadCheckDatabase() {
  vi.resetModules();
  const module = await import("./db");
  return module.checkDatabase;
}

function queueReadySchema(
  columnCount = 1,
  orderLinkColumnCount = 1,
  nonUnique: number | null = 0
) {
  for (let index = 0; index < 7; index += 1) {
    executeMock.mockResolvedValueOnce([]);
  }
  executeMock.mockResolvedValueOnce([
    [{ columnCount, orderLinkColumnCount, nonUnique }],
    [],
  ]);
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("DATABASE_URL", "mysql://test:test@127.0.0.1:3306/xauterminal");
  executeMock.mockReset();
  createPoolMock.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("checkDatabase", () => {
  it("fails closed without a database URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const checkDatabase = await loadCheckDatabase();

    await expect(checkDatabase()).resolves.toBe(false);
    expect(createPoolMock).not.toHaveBeenCalled();
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("accepts the required schema and a single-column unique order-link index", async () => {
    queueReadySchema();
    const checkDatabase = await loadCheckDatabase();

    await expect(checkDatabase()).resolves.toBe(true);
    expect(executeMock).toHaveBeenCalledTimes(8);
  });

  it.each([
    {
      columnCount: 0,
      orderLinkColumnCount: 0,
      nonUnique: null,
      label: "missing index",
    },
    {
      columnCount: 2,
      orderLinkColumnCount: 1,
      nonUnique: 0,
      label: "composite index",
    },
    {
      columnCount: 1,
      orderLinkColumnCount: 1,
      nonUnique: 1,
      label: "non-unique index",
    },
  ])(
    "rejects an invalid order-link index ($label)",
    async ({ columnCount, orderLinkColumnCount, nonUnique }) => {
      queueReadySchema(columnCount, orderLinkColumnCount, nonUnique);
      const checkDatabase = await loadCheckDatabase();

      await expect(checkDatabase()).rejects.toThrow(
        "Required unique order-link index is missing."
      );
    }
  );

  it("propagates a database schema error instead of reporting ready", async () => {
    executeMock.mockResolvedValueOnce([]);
    executeMock.mockRejectedValueOnce(
      Object.assign(new Error("column is missing"), {
        code: "ER_BAD_FIELD_ERROR",
      })
    );
    const checkDatabase = await loadCheckDatabase();

    await expect(checkDatabase()).rejects.toMatchObject({
      code: "ER_BAD_FIELD_ERROR",
    });
  });
});
