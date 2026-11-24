// Exact port of packages/shared/src/allocation.ts calculator (BigInt rational arithmetic)
function validateAllocationConfig(config) {
  const validId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
  if (!config || !Array.isArray(config.columns) || !Array.isArray(config.pockets))
    throw new Error("Konfigurasi alokasi tidak valid");
  const columns = new Map();
  for (const col of config.columns) {
    if (!col || !validId(col.id) || typeof col.name !== "string" || !col.name.trim() || columns.has(col.id))
      throw new Error(`Kolom alokasi tidak valid: ${col?.id}`);
    columns.set(col.id, col);
  }
  const deps = new Map();
  const visit = (expr, refs) => {
    if (!expr || typeof expr !== "object") throw new Error("Ekspresi alokasi tidak valid");
    switch (expr.type) {
      case "income":
      case "jobs":
        return;
      case "fixed":
        if (!Number.isSafeInteger(expr.value)) throw new Error("Nominal fixed tidak valid");
        return;
      case "column":
        if (!columns.has(expr.id)) throw new Error(`Kolom tidak ditemukan: ${expr.id}`);
        refs.add(expr.id);
        return;
      case "add":
      case "subtract":
        visit(expr.left, refs);
        visit(expr.right, refs);
        return;
      case "multiply":
        if (!Number.isSafeInteger(expr.numerator) || !Number.isSafeInteger(expr.denominator) || expr.denominator <= 0)
          throw new Error("Pengali tidak valid");
        visit(expr.expression, refs);
        return;
      default:
        throw new Error(`Tipe ekspresi tidak didukung: ${expr.type}`);
    }
  };
  for (const col of config.columns) {
    const refs = new Set();
    visit(col.expression, refs);
    deps.set(col.id, refs);
  }
  const visiting = new Set();
  const visited = new Set();
  const order = [];
  const walk = (id) => {
    if (visiting.has(id)) throw new Error(`Siklus rumus alokasi pada ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const r of deps.get(id)) walk(r);
    visiting.delete(id);
    visited.add(id);
    order.push(id);
  };
  for (const id of columns.keys()) walk(id);
  const assigned = new Set();
  const pocketIds = new Set();
  for (const p of config.pockets) {
    if (!p || !validId(p.id) || pocketIds.has(p.id) || typeof p.name !== "string" || !p.name.trim() || !Array.isArray(p.columnIds))
      throw new Error(`Kantong alokasi tidak valid: ${p?.id}`);
    pocketIds.add(p.id);
    for (const id of p.columnIds) {
      if (!columns.has(id) || assigned.has(id))
        throw new Error(`Kolom kantong tidak valid/duplikat: ${id}`);
      assigned.add(id);
    }
  }
  return order;
}

function roundFraction(n, d) {
  const abs = n < 0n ? -n : n;
  const mag = (abs * 2n + d) / (2n * d);
  const res = n < 0n ? -mag : mag;
  if (res > BigInt(Number.MAX_SAFE_INTEGER) || res < -BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("Hasil alokasi melebihi batas aman");
  return Number(res);
}

function calculateAllocationPeriod(period, config, incomeByDay, jobsByDay) {
  const order = validateAllocationConfig(config);
  const byId = new Map(config.columns.map((c) => [c.id, c]));
  const [y, m] = period.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const totals = {
    income: 0,
    jobs: 0,
    columns: Object.fromEntries(config.columns.map((c) => [c.id, 0])),
    pockets: Object.fromEntries(config.pockets.map((p) => [p.id, 0])),
  };
  const days = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${period}-${String(d).padStart(2, "0")}`;
    const income = incomeByDay.get(date) ?? 0;
    const jobs = jobsByDay.get(date) ?? 0;
    const columns = {};
    const evalExpr = (expr) => {
      switch (expr.type) {
        case "income":
          return { n: BigInt(income), d: 1n };
        case "jobs":
          return { n: BigInt(jobs), d: 1n };
        case "fixed":
          return { n: BigInt(expr.value), d: 1n };
        case "column":
          return { n: BigInt(columns[expr.id]), d: 1n };
        case "multiply": {
          const a = evalExpr(expr.expression);
          return {
            n: a.n * BigInt(expr.numerator),
            d: a.d * BigInt(expr.denominator),
          };
        }
        case "add":
        case "subtract": {
          const a = evalExpr(expr.left);
          const b = evalExpr(expr.right);
          return {
            n: a.n * b.d + (expr.type === "add" ? 1n : -1n) * b.n * a.d,
            d: a.d * b.d,
          };
        }
      }
    };
    for (const id of order) {
      const f = evalExpr(byId.get(id).expression);
      columns[id] = roundFraction(f.n, f.d);
      totals.columns[id] += columns[id];
    }
    const pockets = {};
    for (const p of config.pockets) {
      pockets[p.id] = p.columnIds.reduce((acc, cid) => acc + columns[cid], 0);
      totals.pockets[p.id] += pockets[p.id];
    }
    totals.income += income;
    totals.jobs += jobs;
    days.push({ date, income, jobs, columns, pockets });
  }
  return { days, totals };
}


export { validateAllocationConfig, calculateAllocationPeriod };
