// @ts-expect-error Workers typecheck does not include Node's built-in SQLite types.
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/d1";
import { afterAll, describe, expect, it } from "vitest";
import { getCurrentCashFlow } from "./expense-service";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE expenses (id INTEGER PRIMARY KEY, branch_id INTEGER NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, transaction_date TEXT, created_at TEXT NOT NULL);
INSERT INTO expenses VALUES
  (1, 1, 'INCOME', 100, '2026-11-01', '2026-11-01'),
  (2, 1, 'EXPENSE', 20, NULL, '2026-11-01 18:00:00'),
  (3, 2, 'INCOME', 500, '2026-11-02', '2026-11-02'),
  (4, 1, 'INCOME', 999, '2026-11-20', '2026-11-20'),
  (5, 1, 'INCOME', 999, '2026-10-31', '2026-10-31');`);
const db = drizzle({
  prepare(query: string) {
    return {
      bind(...values: unknown[]) {
        return {
          async raw() {
            const s = sqlite.prepare(query);
            s.setReturnArrays(true);
            return s.all(...values);
          },
        };
      },
    };
  },
} as unknown as D1Database);
afterAll(() => sqlite.close());

describe("current cash flow", () => {
  it("aggregates by Jakarta date, limits the current period, and scopes branches", async () => {
    const result = await getCurrentCashFlow(db, {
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
    const other = await getCurrentCashFlow(db, {
      canViewAll: false,
      userBranchIds: [1],
      branchId: 2,
      today: "2026-11-19",
    });
    expect(other.days).toEqual([]);
    const all = await getCurrentCashFlow(db, {
      canViewAll: true,
      userBranchIds: [],
      today: "2026-11-19",
    });
    expect(all.days[1]).toMatchObject({ totalIncome: 500, totalExpense: 20 });
  });
});
