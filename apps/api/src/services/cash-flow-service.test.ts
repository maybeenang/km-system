import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestPg } from "../test-helpers/pglite";
import { getCurrentCashFlow } from "./expense-service";

let pg: Awaited<ReturnType<typeof createTestPg>>;

beforeAll(async () => {
  pg = await createTestPg({ seed: true });
  await pg.pglite.exec(`
    INSERT INTO branches (id, name) VALUES (2, 'Cabang 2');
    INSERT INTO expenses (branch_id, created_by, type, title, amount, transaction_date, created_at) VALUES
      (1, 1, 'INCOME', 'A', 100, '2026-11-01', '2026-11-01T00:00:00Z'),
      (1, 1, 'EXPENSE', 'B', 20, NULL, '2026-11-01T18:00:00Z'),
      (2, 1, 'INCOME', 'C', 500, '2026-11-02', '2026-11-02T00:00:00Z'),
      (1, 1, 'INCOME', 'D', 999, '2026-11-20', '2026-11-20T00:00:00Z'),
      (1, 1, 'INCOME', 'E', 999, '2026-10-31', '2026-10-31T00:00:00Z');
  `);
});

afterAll(async () => {
  await pg.close();
});

describe("current cash flow", () => {
  it("aggregates by Jakarta date, limits the current period, and scopes branches", async () => {
    const result = await getCurrentCashFlow(pg.db, {
      canViewAll: false,
      userBranchIds: [1],
      today: "2026-11-19",
    });
    expect(result).toEqual({
      startDate: "2026-11-01",
      endDate: "2026-11-19",
      days: [
        { date: "2026-11-01", totalIncome: 100, totalExpense: 0 },
        { date: "2026-11-02", totalIncome: 0, totalExpense: 20 },
      ],
    });
    const other = await getCurrentCashFlow(pg.db, {
      canViewAll: false,
      userBranchIds: [1],
      branchId: 2,
      today: "2026-11-19",
    });
    expect(other.days).toEqual([]);
    const all = await getCurrentCashFlow(pg.db, {
      canViewAll: true,
      userBranchIds: [],
      today: "2026-11-19",
    });
    expect(all.days[1]).toMatchObject({ totalIncome: 500, totalExpense: 20 });
  });
});
