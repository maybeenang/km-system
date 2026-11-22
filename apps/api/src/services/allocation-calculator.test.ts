import { describe, expect, it } from "vitest";
import {
  calculateAllocation,
  validateAllocation,
  type AllocationConfiguration,
  type AllocationExpression,
} from "@bengkel/shared";

const income: AllocationExpression = { type: "income" };
const fixed = (value: number): AllocationExpression => ({
  type: "fixed",
  value,
});
const ref = (id: string): AllocationExpression => ({ type: "column", id });
const subtract = (
  left: AllocationExpression,
  right: AllocationExpression,
): AllocationExpression => ({ type: "subtract", left, right });
const multiply = (
  expression: AllocationExpression,
  numerator: number,
  denominator: number,
): AllocationExpression => ({
  type: "multiply",
  expression,
  numerator,
  denominator,
});
const config: AllocationConfiguration = {
  columns: [
    { id: "zakat", name: "Zakat", expression: multiply(income, 25, 1000) },
    {
      id: "investasi",
      name: "Investasi",
      expression: multiply(subtract(income, ref("zakat")), 3, 10),
    },
    {
      id: "pendidikan",
      name: "Pendidikan",
      expression: multiply(subtract(income, ref("zakat")), 1, 10),
    },
    {
      id: "konsumtif",
      name: "Konsumtif",
      expression: multiply(subtract(income, ref("zakat")), 1, 10),
    },
    { id: "rutin", name: "Rutin", expression: fixed(150000) },
    { id: "entertain", name: "Entertain", expression: fixed(100000) },
    {
      id: "tabungan",
      name: "Tabungan",
      expression: [
        "zakat",
        "investasi",
        "pendidikan",
        "konsumtif",
        "rutin",
        "entertain",
      ].reduce<AllocationExpression>((a, id) => subtract(a, ref(id)), income),
    },
  ],
  pockets: [
    {
      id: "a",
      name: "Kantong A",
      columnIds: ["zakat", "pendidikan", "investasi"],
    },
  ],
};

describe("daily allocation calculator", () => {
  it("calculates daily columns, pockets and monthly sums including zero-income days", () => {
    const report = calculateAllocation(config, [
      { date: "2026-11-02", income: 600000, jobs: 5 },
      { date: "2026-11-03", income: 0, jobs: 0 },
    ]);
    expect(report.days[0].columns).toMatchObject({
      zakat: 15000,
      investasi: 175500,
      pendidikan: 58500,
      konsumtif: 58500,
      rutin: 150000,
      entertain: 100000,
      tabungan: 42500,
    });
    expect(report.days[0].pockets.a).toBe(249000);
    expect(report.days[1].columns.tabungan).toBe(-250000);
    expect(report.totals.columns.tabungan).toBe(-207500);
    expect(report.totals.jobs).toBe(5);
  });
  it("rounds each column half away from zero before dependent columns", () => {
    const result = calculateAllocation(
      {
        columns: [
          {
            id: "dependent",
            name: "Dependent",
            expression: multiply(ref("positive"), 1, 2),
          },
          {
            id: "positive",
            name: "Positive",
            expression: multiply(fixed(5), 1, 2),
          },
          {
            id: "negative",
            name: "Negative",
            expression: multiply(fixed(-5), 1, 2),
          },
        ],
        pockets: [],
      },
      [{ date: "2026-11-01", income: 0, jobs: 0 }],
    );
    expect(result.days[0].columns).toMatchObject({
      positive: 3,
      negative: -3,
      dependent: 2,
    });
  });
  it("rejects missing references, cycles and a column in two pockets", () => {
    expect(() =>
      validateAllocation({
        columns: [{ id: "a", name: "A", expression: ref("missing") }],
        pockets: [],
      }),
    ).toThrow(/tidak ditemukan/);
    expect(() =>
      validateAllocation({
        columns: [
          { id: "a", name: "A", expression: ref("b") },
          { id: "b", name: "B", expression: ref("a") },
        ],
        pockets: [],
      }),
    ).toThrow(/melingkar/);
    expect(() =>
      validateAllocation({
        ...config,
        pockets: [
          { id: "a", name: "A", columnIds: ["zakat"] },
          { id: "b", name: "B", columnIds: ["zakat"] },
        ],
      }),
    ).toThrow(/sudah digunakan/);
  });
  it("uses completed job count independently from income", () => {
    const result = calculateAllocation(
      {
        columns: [
          {
            id: "makan",
            name: "Makan",
            expression: multiply({ type: "jobs" }, 10000, 1),
          },
        ],
        pockets: [],
      },
      [
        { date: "2026-11-02", income: 0, jobs: 3 },
        { date: "2026-11-10", income: 600000, jobs: 0 },
      ],
    );
    expect(result.days.map((day) => day.columns.makan)).toEqual([30000, 0]);
  });
});
