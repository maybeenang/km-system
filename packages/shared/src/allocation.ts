/** A deliberately restricted expression tree; decimal multipliers are exact fractions. */
export type AllocationExpression =
  | { type: "income" }
  | { type: "jobs" }
  | { type: "fixed"; value: number }
  | { type: "column"; id: string }
  | {
      type: "add" | "subtract";
      left: AllocationExpression;
      right: AllocationExpression;
    }
  | {
      type: "multiply";
      expression: AllocationExpression;
      numerator: number;
      denominator: number;
    };

export type AllocationColumn = {
  id: string;
  name: string;
  expression: AllocationExpression;
};
export type AllocationPocket = {
  id: string;
  name: string;
  columnIds: string[];
};
export type AllocationConfiguration = {
  columns: AllocationColumn[];
  pockets: AllocationPocket[];
};
export type AllocationSource = { date: string; income: number; jobs: number };
export type AllocationDay = AllocationSource & {
  columns: Record<string, number>;
  pockets: Record<string, number>;
};
export type AllocationResult = {
  days: AllocationDay[];
  totals: {
    income: number;
    jobs: number;
    columns: Record<string, number>;
    pockets: Record<string, number>;
  };
};

const MAX_COLUMNS = 100;
const MAX_DEPTH = 24;
const MAX_NODES = 2000;
const MAX_INTEGER = Number.MAX_SAFE_INTEGER;

function safeInteger(value: unknown, label: string): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    throw new Error(`${label} harus berupa bilangan bulat aman`);
}

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

/** Validate all references and return dependency order, independent of display order. */
export function validateAllocation(config: AllocationConfiguration): string[] {
  if (
    !config ||
    !Array.isArray(config.columns) ||
    !Array.isArray(config.pockets) ||
    config.columns.length > MAX_COLUMNS ||
    config.pockets.length > MAX_COLUMNS
  )
    throw new Error("Konfigurasi alokasi tidak valid");
  const columns = new Map<string, AllocationColumn>();
  for (const column of config.columns) {
    if (
      !column ||
      !validId(column.id) ||
      typeof column.name !== "string" ||
      !column.name.trim() ||
      column.name.length > 100 ||
      columns.has(column.id)
    )
      throw new Error("Kolom alokasi tidak valid atau ID duplikat");
    columns.set(column.id, column);
  }
  const dependencies = new Map<string, Set<string>>();
  let nodes = 0;
  const visitExpression = (
    expression: AllocationExpression,
    depth: number,
    refs: Set<string>,
  ): void => {
    if (
      !expression ||
      typeof expression !== "object" ||
      depth > MAX_DEPTH ||
      ++nodes > MAX_NODES
    )
      throw new Error("Rumus terlalu kompleks atau tidak valid");
    switch (expression.type) {
      case "income":
      case "jobs":
        return;
      case "fixed":
        safeInteger(expression.value, "Nominal");
        return;
      case "column":
        if (!validId(expression.id) || !columns.has(expression.id))
          throw new Error(`Referensi kolom tidak ditemukan: ${expression.id}`);
        refs.add(expression.id);
        return;
      case "add":
      case "subtract":
        visitExpression(expression.left, depth + 1, refs);
        visitExpression(expression.right, depth + 1, refs);
        return;
      case "multiply":
        safeInteger(expression.numerator, "Pembilang");
        safeInteger(expression.denominator, "Penyebut");
        if (expression.denominator <= 0)
          throw new Error("Penyebut harus positif");
        visitExpression(expression.expression, depth + 1, refs);
        return;
      default:
        throw new Error("Operasi rumus tidak didukung");
    }
  };
  for (const column of config.columns) {
    const refs = new Set<string>();
    visitExpression(column.expression, 0, refs);
    dependencies.set(column.id, refs);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const order: string[] = [];
  const walk = (id: string): void => {
    if (visiting.has(id)) throw new Error("Rumus memiliki referensi melingkar");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const ref of dependencies.get(id)!) walk(ref);
    visiting.delete(id);
    visited.add(id);
    order.push(id);
  };
  for (const id of columns.keys()) walk(id);
  const pocketIds = new Set<string>();
  const assigned = new Set<string>();
  for (const pocket of config.pockets) {
    if (
      !pocket ||
      !validId(pocket.id) ||
      pocketIds.has(pocket.id) ||
      typeof pocket.name !== "string" ||
      !pocket.name.trim() ||
      pocket.name.length > 100 ||
      !Array.isArray(pocket.columnIds)
    )
      throw new Error("Kantong tidak valid atau ID duplikat");
    pocketIds.add(pocket.id);
    for (const id of pocket.columnIds) {
      if (!columns.has(id) || assigned.has(id))
        throw new Error(
          `Kolom kantong tidak ditemukan atau sudah digunakan: ${id}`,
        );
      assigned.add(id);
    }
  }
  return order;
}

type Fraction = { n: bigint; d: bigint };
const fraction = (n: bigint, d = 1n): Fraction => ({ n, d });
function round(value: Fraction): number {
  // Nearest integer; exact halves are rounded away from zero, including negatives.
  const abs = value.n < 0n ? -value.n : value.n;
  const magnitude = (abs * 2n + value.d) / (2n * value.d);
  const result = value.n < 0n ? -magnitude : magnitude;
  if (result > BigInt(MAX_INTEGER) || result < -BigInt(MAX_INTEGER))
    throw new Error("Hasil alokasi di luar batas aman");
  return Number(result);
}

export function calculateAllocation(
  config: AllocationConfiguration,
  sources: AllocationSource[],
): AllocationResult {
  const order = validateAllocation(config);
  const byId = new Map(config.columns.map((column) => [column.id, column]));
  const totals: AllocationResult["totals"] = {
    income: 0,
    jobs: 0,
    columns: Object.assign(
      Object.create(null),
      Object.fromEntries(config.columns.map((c) => [c.id, 0])),
    ),
    pockets: Object.assign(
      Object.create(null),
      Object.fromEntries(config.pockets.map((p) => [p.id, 0])),
    ),
  };
  const sum = (a: number, b: number): number => {
    const result = a + b;
    safeInteger(result, "Total");
    return result;
  };
  const seenDates = new Set<string>();
  const days = sources.map((source): AllocationDay => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(source.date) || seenDates.has(source.date))
      throw new Error("Tanggal alokasi tidak valid atau duplikat");
    seenDates.add(source.date);
    safeInteger(source.income, "Pemasukan");
    safeInteger(source.jobs, "Jumlah WO");
    if (source.income < 0 || source.jobs < 0)
      throw new Error("Sumber alokasi tidak boleh negatif");
    const columns: Record<string, number> = Object.create(null);
    const evaluate = (expr: AllocationExpression): Fraction => {
      switch (expr.type) {
        case "income":
          return fraction(BigInt(source.income));
        case "jobs":
          return fraction(BigInt(source.jobs));
        case "fixed":
          return fraction(BigInt(expr.value));
        case "column":
          return fraction(BigInt(columns[expr.id]));
        case "multiply": {
          const a = evaluate(expr.expression);
          return fraction(
            a.n * BigInt(expr.numerator),
            a.d * BigInt(expr.denominator),
          );
        }
        case "add":
        case "subtract": {
          const a = evaluate(expr.left),
            b = evaluate(expr.right);
          return fraction(
            a.n * b.d + (expr.type === "add" ? 1n : -1n) * b.n * a.d,
            a.d * b.d,
          );
        }
      }
    };
    for (const id of order)
      columns[id] = round(evaluate(byId.get(id)!.expression));
    const pockets: Record<string, number> = Object.create(null);
    for (const pocket of config.pockets)
      pockets[pocket.id] = pocket.columnIds.reduce(
        (total, id) => sum(total, columns[id]),
        0,
      );
    totals.income = sum(totals.income, source.income);
    totals.jobs = sum(totals.jobs, source.jobs);
    for (const column of config.columns)
      totals.columns[column.id] = sum(
        totals.columns[column.id],
        columns[column.id],
      );
    for (const pocket of config.pockets)
      totals.pockets[pocket.id] = sum(
        totals.pockets[pocket.id],
        pockets[pocket.id],
      );
    return { ...source, columns, pockets };
  });
  return { days, totals };
}
