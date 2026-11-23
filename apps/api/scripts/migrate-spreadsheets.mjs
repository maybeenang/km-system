import { DatabaseSync } from "node:sqlite";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultConfigPath = resolve(apiDir, ".private/migration-config.json");

const MONTH_MAP = {
  januari: 1,
  january: 1,
  jan: 1,
  februari: 2,
  february: 2,
  feb: 2,
  maret: 3,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  june: 6,
  jun: 6,
  juli: 7,
  july: 7,
  jul: 7,
  agustus: 8,
  august: 8,
  ags: 8,
  agu: 8,
  aug: 8,
  september: 9,
  sep: 9,
  oktober: 10,
  october: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  desember: 12,
  december: 12,
  des: 12,
  dec: 12,
};

const IGNORED_SHEETS = new Set([
  "template",
  "logger",
  "catatan",
  "catatan km",
  "logger backup",
  "copy of logger",
]);

function decodeXml(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function readZipEntries(filePath) {
  const buf = readFileSync(filePath);
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error(`Bukan file ZIP/XLSX valid: ${filePath}`);
  const cdCount = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map();
  let pos = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50)
      throw new Error(`Central directory corrupt di ${filePath}`);
    const compression = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.toString("utf8", pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;

    if (buf.readUInt32LE(localOffset) !== 0x04034b50)
      throw new Error(`Local header corrupt untuk ${name}`);
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const slice = buf.subarray(dataStart, dataStart + compSize);
    if (compression === 0) entries.set(name, slice);
    else if (compression === 8) entries.set(name, inflateRawSync(slice));
    else throw new Error(`Metode kompresi tidak didukung (${compression}) untuk ${name}`);
  }
  return entries;
}

function parseAttr(attrText, name) {
  const m = new RegExp(`\\b${name}="([^"]*)"`, "i").exec(attrText);
  return m ? decodeXml(m[1]) : null;
}

function colRefToIndex(ref) {
  const m = /^([A-Z]+)/.exec(ref);
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseXlsx(filePath) {
  const entries = readZipEntries(filePath);
  const sst = [];
  const sstBuf = entries.get("xl/sharedStrings.xml");
  if (sstBuf) {
    const xml = sstBuf.toString("utf8");
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let siMatch;
    while ((siMatch = siRegex.exec(xml))) {
      let text = "";
      const tRegex = /<t\b[^>]*\/>|<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let tMatch;
      while ((tMatch = tRegex.exec(siMatch[1]))) {
        if (tMatch[1] !== undefined) text += decodeXml(tMatch[1]);
      }
      sst.push(text);
    }
  }

  const rels = new Map();
  const relsXml = entries.get("xl/_rels/workbook.xml.rels")?.toString("utf8");
  if (!relsXml) throw new Error(`workbook.xml.rels hilang di ${filePath}`);
  const relRegex = /<Relationship\b([^>]*)\/?>/g;
  let relMatch;
  while ((relMatch = relRegex.exec(relsXml))) {
    const id = parseAttr(relMatch[1], "Id");
    const target = parseAttr(relMatch[1], "Target");
    if (id && target) {
      const clean = target.replace(/^\/+/, "");
      rels.set(id, clean.startsWith("xl/") ? clean : `xl/${clean}`);
    }
  }

  const wbXml = entries.get("xl/workbook.xml")?.toString("utf8");
  if (!wbXml) throw new Error(`workbook.xml hilang di ${filePath}`);
  const sheets = [];
  const shRegex = /<sheet\b([^>]*)\/?>/g;
  let shMatch;
  while ((shMatch = shRegex.exec(wbXml))) {
    const name = parseAttr(shMatch[1], "name");
    const rid =
      parseAttr(shMatch[1], "r:id") ||
      parseAttr(shMatch[1], "id");
    if (name && rid && rels.has(rid)) {
      sheets.push({ name, path: rels.get(rid) });
    }
  }

  const readSheetRows = (sheetPath) => {
    const xml = entries.get(sheetPath)?.toString("utf8");
    if (!xml) throw new Error(`Worksheet hilang: ${sheetPath}`);
    const rows = [];
    const rowRegex = /<row\b[^>]*\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g;
    let rMatch;
    while ((rMatch = rowRegex.exec(xml))) {
      if (rMatch[1] === undefined) continue;
      const rowNum = Number(parseAttr(rMatch[1], "r") || 0);
      const cells = {};
      const cellRegex = /<c\b([^>]*?)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cMatch;
      while ((cMatch = cellRegex.exec(rMatch[2]))) {
        if (cMatch[1] !== undefined) continue;
        const attrs = cMatch[2];
        const body = cMatch[3] || "";
        const ref = parseAttr(attrs, "r");
        if (!ref) continue;
        const ci = colRefToIndex(ref);
        const type = parseAttr(attrs, "t");
        let val = null;
        if (type === "inlineStr") {
          const tParts = [];
          const tRegex = /<t\b[^>]*\/>|<t\b[^>]*>([\s\S]*?)<\/t>/g;
          let tm;
          while ((tm = tRegex.exec(body))) {
            if (tm[1] !== undefined) tParts.push(decodeXml(tm[1]));
          }
          val = tParts.join("");
        } else {
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
          if (vMatch) {
            const raw = decodeXml(vMatch[1]);
            val = type === "s" ? sst[Number(raw)] ?? "" : raw;
          }
        }
        if (val !== null) cells[ci] = val;
      }
      if (Object.keys(cells).length > 0) rows.push({ rowNum, cells });
    }
    return rows;
  };

  return { sheets, readSheetRows };
}

function detectYearMonth(name) {
  const nl = name.trim().toLowerCase();
  if (IGNORED_SHEETS.has(nl)) return null;
  for (const [key, month] of Object.entries(MONTH_MAP).sort(
    (a, b) => b[0].length - a[0].length,
  )) {
    if (new RegExp(`\\b${key}\\b`, "i").test(nl)) {
      const ymMatch = /(202\d)/.exec(nl);
      const year = ymMatch ? Number(ymMatch[1]) : 2025;
      return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
    }
  }
  return null;
}

function isValidCalendarDate(year, month, day) {
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function formatUtcTimestampFromJakartaParts(year, month, day, hour, min, sec) {
  const utcMs = Date.UTC(year, month - 1, day, hour, min, sec) - 7 * 3600_000;
  const d = new Date(utcMs);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function parseLogTimestamp(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const f = Number(s);
    if (f >= 40000 && f <= 60000) {
      const days = Math.floor(f);
      const fracSeconds = Math.round((f - days) * 86400);
      const msJakartaAsUtc =
        Date.UTC(1899, 11, 30) + days * 86400_000 + fracSeconds * 1000;
      const jd = new Date(msJakartaAsUtc);
      const pad = (n) => String(n).padStart(2, "0");
      const year = jd.getUTCFullYear();
      const month = jd.getUTCMonth() + 1;
      const day = jd.getUTCDate();
      const dateJakarta = `${year}-${pad(month)}-${pad(day)}`;
      const utcTimestamp = formatUtcTimestampFromJakartaParts(
        year,
        month,
        day,
        jd.getUTCHours(),
        jd.getUTCMinutes(),
        jd.getUTCSeconds(),
      );
      return { dateJakarta, period: dateJakarta.slice(0, 7), utcTimestamp };
    }
  }
  const m =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})[,\s]+(\d{1,2})[.:](\d{2})[.:](\d{2})$/.exec(
      s,
    );
  if (m) {
    const [, dd, mm, yyyy, hh, mi, ss] = m.map(Number);
    if (!isValidCalendarDate(yyyy, mm, dd))
      throw new Error(`Tanggal log tidak valid: ${s}`);
    const pad = (n) => String(n).padStart(2, "0");
    const dateJakarta = `${yyyy}-${pad(mm)}-${pad(dd)}`;
    return {
      dateJakarta,
      period: dateJakarta.slice(0, 7),
      utcTimestamp: formatUtcTimestampFromJakartaParts(
        yyyy,
        mm,
        dd,
        hh,
        mi,
        ss,
      ),
    };
  }
  throw new Error(`Format tanggal log tidak dikenal: ${JSON.stringify(raw)}`);
}

function normalizeStatus(raw, period, naAsLunasBeforePeriod) {
  const s = String(raw ?? "").trim();
  const u = s.toUpperCase();
  if (u === "HUTANG") return "HUTANG";
  if (u === "N/A" || u === "NA") {
    if (naAsLunasBeforePeriod && period < naAsLunasBeforePeriod) return "LUNAS";
    return "NA";
  }
  if (u === "LUNAS" || u === "LUNAD" || u === "LUNAA" || /\bLUNAS\b/.test(u)) {
    return "LUNAS";
  }
  throw new Error(`Status tidak dikenal: ${JSON.stringify(raw)}`);
}

function extractLid(senderRaw) {
  const s = String(senderRaw ?? "").trim();
  const m = /(\d+@lid)$/.exec(s);
  if (!m) throw new Error(`Sender tidak memiliki @lid yang valid: ${JSON.stringify(senderRaw)}`);
  return m[1];
}

function nextPeriod(period) {
  const [y, m] = period.split("-").map(Number);
  return m === 12
    ? `${y + 1}-01`
    : `${y}-${String(m + 1).padStart(2, "0")}`;
}

function listPeriodsBetween(start, end) {
  const res = [];
  let cur = start;
  while (cur <= end) {
    res.push(cur);
    cur = nextPeriod(cur);
  }
  return res;
}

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

function findLocalD1SqlitePath() {
  const dbDir = resolve(
    apiDir,
    ".wrangler/state/v3/d1/miniflare-D1DatabaseObject",
  );
  const files = readdirSync(dbDir).filter((f) => f.endsWith(".sqlite"));
  if (files.length !== 1)
    throw new Error(`Database D1 lokal tidak dapat ditentukan secara unik di ${dbDir}`);
  return resolve(dbDir, files[0]);
}

function loadMasterMaps(db, config) {
  const branchRows = db.prepare("SELECT id, name FROM branches").all();
  const branchByName = new Map(branchRows.map((b) => [b.name, b]));
  const userRows = db
    .prepare("SELECT id, username, name, is_active FROM users")
    .all();
  const userByUsername = new Map(userRows.map((u) => [u.username, u]));

  const createdBy = userByUsername.get(config.createdByUsername);
  if (!createdBy)
    throw new Error(`Akun createdByUsername tidak ditemukan: ${config.createdByUsername}`);
  const systemUser = userByUsername.get("__system_automatic_closing__");
  if (!systemUser)
    throw new Error("Akun sistem __system_automatic_closing__ tidak ditemukan");

  const resolvedSenderMap = new Map();
  for (const [lid, username] of Object.entries(config.senderMap)) {
    if (username === null) {
      resolvedSenderMap.set(lid, null);
    } else {
      const u = userByUsername.get(username);
      if (!u) throw new Error(`User pemetaan sender tidak ditemukan: ${username} (${lid})`);
      resolvedSenderMap.set(lid, u);
    }
  }

  for (const bc of config.branches) {
    if (!branchByName.has(bc.name))
      throw new Error(`Cabang tidak ditemukan di DB: ${bc.name}`);
  }

  return { branchByName, userByUsername, createdBy, systemUser, resolvedSenderMap };
}

function buildMigrationPlan(config, master) {
  const customerVariants = new Map(); // lower -> Map(exact -> count)
  const branchPlans = [];

  for (const bc of config.branches) {
    const branchRow = master.branchByName.get(bc.name);
    const filePath = resolve(apiDir, bc.file);
    if (!existsSync(filePath))
      throw new Error(`File Excel tidak ditemukan: ${filePath}`);
    const xlsx = parseXlsx(filePath);
    const excludedRows = new Set(bc.excludeLogRows ?? []);

    // 1. Parse monthly sheets
    const sheetDaily = new Map(); // date -> { unit, incomeK, extraK, sheetName }
    const monthSheets = new Map(); // YYYY-MM -> sheetName
    for (const sh of xlsx.sheets) {
      const ym = detectYearMonth(sh.name);
      if (!ym) continue;
      if (monthSheets.has(ym))
        throw new Error(`Sheet bulan duplikat (${ym}) di ${bc.name}: ${sh.name}`);
      monthSheets.set(ym, sh.name);
      const rows = xlsx.readSheetRows(sh.path);
      let hdrIdx = -1;
      for (let i = 0; i < Math.min(3, rows.length); i++) {
        const vals = Object.values(rows[i].cells).map((v) =>
          String(v ?? "").trim().toUpperCase(),
        );
        if (vals.includes("TANGGAL") && vals.includes("UNIT")) {
          hdrIdx = i;
          break;
        }
      }
      if (hdrIdx === -1)
        throw new Error(`Header TANGGAL/UNIT tidak ditemukan di ${bc.name} -> ${sh.name}`);
      const hdr = rows[hdrIdx].cells;
      const unitCol = Object.keys(hdr).find(
        (ci) => String(hdr[ci]).trim().toUpperCase() === "UNIT",
      );
      const incCol = Object.keys(hdr).find((ci) =>
        String(hdr[ci]).trim().toUpperCase().includes("PENDAPATAN"),
      );
      const extraCol = Object.keys(hdr).find((ci) => {
        const up = String(hdr[ci]).trim().toUpperCase();
        return up.includes("LEBIH") || up.includes("TAMBAHAN");
      });
      if (unitCol === undefined || incCol === undefined)
        throw new Error(`Kolom UNIT/PENDAPATAN hilang di ${bc.name} -> ${sh.name}`);

      const [year, month] = ym.split("-").map(Number);
      for (const row of rows.slice(hdrIdx + 1)) {
        const dayRaw = String(row.cells[0] ?? "").trim();
        if (!dayRaw || dayRaw.toUpperCase().startsWith("TOTAL")) continue;
        if (!/^\d+(?:\.0+)?$/.test(dayRaw)) continue;
        const day = Math.trunc(Number(dayRaw));
        if (!isValidCalendarDate(year, month, day)) continue;
        const date = `${ym}-${String(day).padStart(2, "0")}`;
        const uRaw = row.cells[unitCol];
        const incRaw = row.cells[incCol];
        const exRaw = extraCol !== undefined ? row.cells[extraCol] : undefined;
        const unit = uRaw !== undefined && uRaw !== "" ? Number(uRaw) : 0;
        const incomeK = incRaw !== undefined && incRaw !== "" ? Number(incRaw) : 0;
        const extraK = exRaw !== undefined && exRaw !== "" ? Number(exRaw) : 0;
        if (!Number.isInteger(unit) || unit < 0)
          throw new Error(`Jumlah unit tidak valid di ${bc.name} ${sh.name} tgl ${day}: ${uRaw}`);
        if (!Number.isFinite(incomeK) || !Number.isFinite(extraK))
          throw new Error(`Nominal tidak valid di ${bc.name} ${sh.name} tgl ${day}`);
        sheetDaily.set(date, { unit, incomeK, extraK, sheetName: sh.name });
      }
    }

    // 2. Parse primary log sheet
    const logSheetMeta = xlsx.sheets.find((s) => s.name === bc.logSheet);
    if (!logSheetMeta)
      throw new Error(`Tab log ${bc.logSheet} tidak ditemukan di ${bc.name}`);
    const logRawRows = xlsx.readSheetRows(logSheetMeta.path);
    const logByDay = new Map();
    const chatIdCounts = new Map();
    const parsedLogs = [];
    for (const row of logRawRows.slice(1)) {
      if (excludedRows.has(row.rowNum)) continue;
      if (!Object.values(row.cells).some((v) => String(v ?? "").trim() !== ""))
        continue;
      const ts = parseLogTimestamp(row.cells[0]);
      if (!ts) throw new Error(`Timestamp kosong di ${bc.name} ${bc.logSheet} R${row.rowNum}`);
      const chatId = String(row.cells[1] ?? "").trim();
      if (!chatId) throw new Error(`chatId kosong di ${bc.name} ${bc.logSheet} R${row.rowNum}`);
      const lid = extractLid(row.cells[2]);
      if (!master.resolvedSenderMap.has(lid))
        throw new Error(`Sender @lid belum dipetakan: ${lid} (${bc.name} R${row.rowNum})`);
      const customer = String(row.cells[3] ?? "").trim();
      if (!customer) throw new Error(`Customer kosong di ${bc.name} ${bc.logSheet} R${row.rowNum}`);
      const paymentStatus = normalizeStatus(
        row.cells[4],
        ts.period,
        bc.naAsLunasBeforePeriod,
      );
      const lowerCust = customer.toLowerCase();
      if (!customerVariants.has(lowerCust)) customerVariants.set(lowerCust, new Map());
      const vMap = customerVariants.get(lowerCust);
      vMap.set(customer, (vMap.get(customer) ?? 0) + 1);

      chatIdCounts.set(chatId, (chatIdCounts.get(chatId) ?? 0) + 1);
      parsedLogs.push({
        rowNum: row.rowNum,
        ...ts,
        chatId,
        lid,
        assignedUser: master.resolvedSenderMap.get(lid),
        customerLower: lowerCust,
        paymentStatus,
      });
    }

    const chatIdSeen = new Map();
    for (const entry of parsedLogs) {
      if (entry.dateJakarta < bc.logStartDate)
        throw new Error(`Baris log sebelum logStartDate (${bc.logStartDate}): ${entry.dateJakarta} R${entry.rowNum}`);
      const count = chatIdCounts.get(entry.chatId);
      const seq = (chatIdSeen.get(entry.chatId) ?? 0) + 1;
      chatIdSeen.set(entry.chatId, seq);
      entry.requestKey =
        count > 1
          ? `mig:${branchRow.id}:log:${entry.chatId}:${seq}`
          : `mig:${branchRow.id}:log:${entry.chatId}`;
      if (!logByDay.has(entry.dateJakarta)) logByDay.set(entry.dateJakarta, []);
      logByDay.get(entry.dateJakarta).push(entry);
    }

    // 3. Determine periods and reconcile daily jobs + price adjustments
    const sortedMonthKeys = [...monthSheets.keys()].sort();
    const minPeriod = sortedMonthKeys[0];
    const maxPeriod =
      config.currentOpenPeriod > sortedMonthKeys.at(-1)
        ? config.currentOpenPeriod
        : sortedMonthKeys.at(-1);
    const periods = listPeriodsBetween(minPeriod, maxPeriod);

    const allDates = new Set([...sheetDaily.keys(), ...logByDay.keys()]);
    const workOrders = [];
    const adjustments = [];
    const logGtSheet = [];
    const sheetGtLog = [];

    for (const date of [...allDates].sort()) {
      const sheetInfo = sheetDaily.get(date) ?? {
        unit: 0,
        incomeK: 0,
        extraK: 0,
        sheetName: null,
      };
      const logs = logByDay.get(date) ?? [];
      const summaryCount =
        date < bc.logStartDate
          ? sheetInfo.unit
          : Math.max(0, sheetInfo.unit - logs.length);

      if (date >= bc.logStartDate) {
        if (logs.length > sheetInfo.unit) {
          logGtSheet.push({ date, sheet: sheetInfo.unit, log: logs.length });
        } else if (sheetInfo.unit > logs.length) {
          sheetGtLog.push({ date, sheet: sheetInfo.unit, log: logs.length });
        }
      }

      const dayWos = [];
      for (const l of logs) {
        dayWos.push({
          requestKey: l.requestKey,
          customerLower: l.customerLower,
          assignedUserId: l.assignedUser ? l.assignedUser.id : null,
          assignedUsername: l.assignedUser ? l.assignedUser.username : null,
          paymentStatus: l.paymentStatus,
          totalAmount: config.basePrice,
          completedAtUtc: l.utcTimestamp,
          dateJakarta: l.dateJakarta,
          description: "Migrasi spreadsheet",
          source: "log",
        });
      }
      const noonUtc = formatUtcTimestampFromJakartaParts(
        Number(date.slice(0, 4)),
        Number(date.slice(5, 7)),
        Number(date.slice(8, 10)),
        12,
        0,
        0,
      );
      for (let i = 1; i <= summaryCount; i++) {
        dayWos.push({
          requestKey: `mig:${branchRow.id}:sum:${date}:${i}`,
          customerLower: null,
          assignedUserId: null,
          assignedUsername: null,
          paymentStatus: "LUNAS",
          totalAmount: config.basePrice,
          completedAtUtc: noonUtc,
          dateJakarta: date,
          description:
            date >= bc.logStartDate
              ? "Migrasi spreadsheet (selisih rekap)"
              : "Migrasi spreadsheet (rekap harian)",
          source: "summary",
        });
      }

      // Price & extra payment reconciliation (A2)
      const targetGrossRp = Math.round((sheetInfo.incomeK + sheetInfo.extraK) * 1000);
      const baseGrossRp = sheetInfo.unit * config.basePrice;
      const diff = targetGrossRp - baseGrossRp;
      if (diff > 0) {
        adjustments.push({
          requestKey: `mig:${branchRow.id}:adj:${date}`,
          dateJakarta: date,
          createdAtUtc: noonUtc,
          amount: diff,
          title:
            sheetInfo.extraK > 0 && sheetInfo.incomeK * 1000 === baseGrossRp
              ? "Bayaran lebih (migrasi spreadsheet)"
              : sheetInfo.extraK > 0
                ? "Penyesuaian harga & bayaran lebih (migrasi spreadsheet)"
                : "Penyesuaian harga pekerjaan (migrasi spreadsheet)",
        });
      } else if (diff < 0 && dayWos.length > 0) {
        let remaining = -diff;
        const order = [
          ...dayWos.filter((w) => w.paymentStatus === "LUNAS"),
          ...dayWos.filter((w) => w.paymentStatus !== "LUNAS"),
        ];
        const perWo = Math.floor(remaining / order.length);
        for (const w of order) {
          const cut = Math.min(w.totalAmount, perWo);
          w.totalAmount -= cut;
          remaining -= cut;
        }
        for (const w of order) {
          if (remaining === 0) break;
          const cut = Math.min(w.totalAmount, remaining);
          w.totalAmount -= cut;
          remaining -= cut;
        }
        if (remaining !== 0) {
          throw new Error(
            `Selisih harga negatif melebihi nilai WO di ${bc.name} ${date}: sisa -${remaining}`,
          );
        }
      }

      workOrders.push(...dayWos);
    }

    // 4. Validate configured allocations
    const allocations = new Map();
    for (const [period, def] of Object.entries(bc.allocations ?? {})) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))
        throw new Error(`Periode alokasi tidak valid di ${bc.name}: ${period}`);
      validateAllocationConfig(def);
      allocations.set(period, def);
    }

    branchPlans.push({
      branchId: branchRow.id,
      branchName: branchRow.name,
      config: bc,
      periods,
      missingSheets: periods.filter((p) => !monthSheets.has(p)),
      workOrders,
      adjustments,
      logGtSheet,
      sheetGtLog,
      allocations,
    });
  }

  // Canonical customer name map (most frequent casing, tie-break first seen)
  const canonicalCustomers = new Map();
  let multiVariantCustomers = 0;
  for (const [lower, vMap] of customerVariants.entries()) {
    if (vMap.size > 1) multiVariantCustomers++;
    let bestName = null;
    let bestCount = -1;
    for (const [name, cnt] of vMap.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestName = name;
      }
    }
    canonicalCustomers.set(lower, bestName);
  }

  return { branchPlans, canonicalCustomers, multiVariantCustomers };
}

function sqlQuote(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  return `'${String(v).replaceAll("'", "''")}'`;
}

function applyPlanToDatabase(db, config, master, plan) {
  const existingClients = db.prepare("SELECT id, name FROM clients").all();
  const clientIdByLower = new Map(
    existingClients.map((c) => [c.name.trim().toLowerCase(), c.id]),
  );

  const insertClient = db.prepare("INSERT INTO clients (name) VALUES (?) RETURNING id");
  for (const [lower, canonical] of plan.canonicalCustomers.entries()) {
    if (!clientIdByLower.has(lower)) {
      const row = insertClient.get(canonical);
      clientIdByLower.set(lower, Number(row.id));
    }
  }

  const insertWo = db.prepare(
    `INSERT OR IGNORE INTO work_orders
     (branch_id, client_id, created_by, request_key, assigned_to, plate_number, description, total_amount, payment_status, work_status, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 'DONE', ?, ?, ?)`,
  );
  const findWoId = db.prepare(
    "SELECT id FROM work_orders WHERE created_by = ? AND request_key = ?",
  );
  const insertWoIncome = db.prepare(
    `INSERT OR IGNORE INTO expenses
     (branch_id, created_by, work_order_id, type, title, amount, notes, category, transaction_date, created_at)
     VALUES (?, ?, ?, 'INCOME', ?, ?, ?, 'Migrasi', ?, ?)`,
  );
  const insertAdjIncome = db.prepare(
    `INSERT OR IGNORE INTO expenses
     (branch_id, created_by, request_key, type, title, amount, notes, category, transaction_date, created_at)
     VALUES (?, ?, ?, 'INCOME', ?, ?, 'Penyesuaian migrasi spreadsheet', 'Migrasi', ?, ?)`,
  );
  const upsertAlloc = db.prepare(
    `INSERT INTO allocation_configs (branch_id, period, definition, revision, updated_by)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(branch_id, period) DO UPDATE SET
       definition = excluded.definition,
       revision = allocation_configs.revision + 1,
       updated_by = excluded.updated_by,
       updated_at = CURRENT_TIMESTAMP`,
  );

  let insertedWos = 0;
  let insertedExpenses = 0;
  for (const bp of plan.branchPlans) {
    for (const wo of bp.workOrders) {
      const clientId = wo.customerLower
        ? clientIdByLower.get(wo.customerLower)
        : null;
      const res = insertWo.run(
        bp.branchId,
        clientId,
        master.createdBy.id,
        wo.requestKey,
        wo.assignedUserId,
        wo.description,
        wo.totalAmount,
        wo.paymentStatus,
        wo.completedAtUtc,
        wo.completedAtUtc,
        wo.completedAtUtc,
      );
      if (res.changes > 0) insertedWos++;
      if (wo.paymentStatus === "LUNAS") {
        const row = findWoId.get(master.createdBy.id, wo.requestKey);
        const incRes = insertWoIncome.run(
          bp.branchId,
          master.createdBy.id,
          row.id,
          `Pembayaran WO #${row.id}`,
          wo.totalAmount,
          wo.description,
          wo.dateJakarta,
          wo.completedAtUtc,
        );
        if (incRes.changes > 0) insertedExpenses++;
      }
    }

    for (const adj of bp.adjustments) {
      const adjRes = insertAdjIncome.run(
        bp.branchId,
        master.createdBy.id,
        adj.requestKey,
        adj.title,
        adj.amount,
        adj.dateJakarta,
        adj.createdAtUtc,
      );
      if (adjRes.changes > 0) insertedExpenses++;
    }

    for (const [period, def] of [...bp.allocations.entries()].sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      upsertAlloc.run(bp.branchId, period, JSON.stringify(def), master.createdBy.id);
    }

    // Close all historical periods strictly before currentOpenPeriod
    for (const period of bp.periods) {
      if (period >= config.currentOpenPeriod) continue;
      const alreadyClosed = db
        .prepare(
          "SELECT id FROM monthly_closings WHERE branch_id = ? AND period = ?",
        )
        .get(bp.branchId, period);
      if (alreadyClosed) continue;

      const allocCfg = db
        .prepare(
          "SELECT id, period, revision, definition FROM allocation_configs WHERE branch_id = ? AND period <= ? ORDER BY period DESC LIMIT 1",
        )
        .get(bp.branchId, period);

      let allocResultJson = null;
      if (allocCfg) {
        const incRows = db
          .prepare(
            `SELECT coalesce(transaction_date, date(created_at, '+7 hours')) AS day, amount
             FROM expenses WHERE branch_id = ? AND type = 'INCOME'
               AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?`,
          )
          .all(bp.branchId, period);
        const jobRows = db
          .prepare(
            `SELECT date(completed_at, '+7 hours') AS day FROM work_orders
             WHERE branch_id = ? AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?`,
          )
          .all(bp.branchId, period);
        const incMap = new Map();
        for (const r of incRows) incMap.set(r.day, (incMap.get(r.day) ?? 0) + r.amount);
        const jobMap = new Map();
        for (const r of jobRows) jobMap.set(r.day, (jobMap.get(r.day) ?? 0) + 1);
        allocResultJson = JSON.stringify(
          calculateAllocationPeriod(
            period,
            JSON.parse(allocCfg.definition),
            incMap,
            jobMap,
          ),
        );
      }

      const closingRow = db
        .prepare(
          `INSERT INTO monthly_closings (branch_id, period, branch_name_snapshot, detail_snapshot_version, total_jobs, total_income, total_expense, net_profit, closed_by)
           SELECT ?, ?, (SELECT name FROM branches WHERE id = ?), 2,
             (SELECT count(*) FROM work_orders WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?),
             coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0),
             coalesce(sum(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0),
             coalesce(sum(CASE WHEN type = 'INCOME' THEN amount ELSE -amount END), 0),
             ?
           FROM expenses WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?
           RETURNING id, total_jobs AS totalJobs, total_income AS totalIncome, total_expense AS totalExpense`,
        )
        .get(
          bp.branchId,
          period,
          bp.branchId,
          bp.branchId,
          period,
          master.systemUser.id,
          bp.branchId,
          period,
        );

      if (allocCfg && allocResultJson) {
        db.prepare(
          `INSERT INTO allocation_snapshots (closing_id, definition, result, config_id, config_period, config_revision)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          closingRow.id,
          allocCfg.definition,
          allocResultJson,
          allocCfg.id,
          allocCfg.period,
          allocCfg.revision,
        );
      }

      db.prepare(
        `UPDATE work_orders SET closing_payment_status = payment_status, closing_id = ?
         WHERE branch_id = ? AND closing_id IS NULL AND work_status = 'DONE' AND strftime('%Y-%m', completed_at, '+7 hours') = ?`,
      ).run(closingRow.id, bp.branchId, period);

      db.prepare(
        `INSERT INTO closing_work_order_snapshots
         (work_order_id, closing_id, client_id, client_name, showroom_name, plate_number, vehicle_info, description, completed_at, amount, payment_status)
         SELECT w.id, w.closing_id, w.client_id, c.name, c.showroom_name, w.plate_number, w.vehicle_info, w.description, w.completed_at, w.total_amount, w.closing_payment_status
         FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id
         WHERE w.closing_id = ?`,
      ).run(closingRow.id);

      db.prepare(
        `UPDATE expenses SET closing_id = ?
         WHERE branch_id = ? AND closing_id IS NULL AND substr(coalesce(transaction_date, date(created_at, '+7 hours')), 1, 7) = ?`,
      ).run(closingRow.id, bp.branchId, period);

      db.prepare(
        `UPDATE expenses SET
         closing_client_name = (SELECT c.name FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id WHERE w.id = expenses.work_order_id),
         closing_showroom_name = (SELECT c.showroom_name FROM work_orders w LEFT JOIN clients c ON c.id = w.client_id WHERE w.id = expenses.work_order_id),
         closing_plate_number = (SELECT w.plate_number FROM work_orders w WHERE w.id = expenses.work_order_id),
         closing_vehicle_info = (SELECT w.vehicle_info FROM work_orders w WHERE w.id = expenses.work_order_id)
         WHERE closing_id = ?`,
      ).run(closingRow.id);

      db.prepare(
        `INSERT INTO audit_logs (user_id, action, entity, entity_id, payload)
         VALUES (NULL, 'CREATE', 'monthly_closings', ?, ?)`,
      ).run(
        closingRow.id,
        JSON.stringify({
          actor: "MIGRATION",
          branchId: bp.branchId,
          period,
          totalJobs: closingRow.totalJobs,
          totalIncome: closingRow.totalIncome,
          totalExpense: closingRow.totalExpense,
        }),
      );
    }
  }

  db.prepare(
    "UPDATE automatic_closing_config SET start_period = ? WHERE id = 1",
  ).run(config.currentOpenPeriod);

  const fkViolations = db.prepare("PRAGMA foreign_key_check").all();
  if (fkViolations.length > 0)
    throw new Error(`Pelanggaran foreign key: ${JSON.stringify(fkViolations)}`);

  return { insertedWos, insertedExpenses };
}

function exportChunkedSql(db, outDir) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  chmodSync(outDir, 0o700);

  const writeChunks = (prefix, statements, chunkSize = 400) => {
    const files = [];
    for (let i = 0; i < statements.length; i += chunkSize) {
      const part = Math.floor(i / chunkSize) + 1;
      const file = resolve(
        outDir,
        `${prefix}-${String(part).padStart(2, "0")}.sql`,
      );
      writeFileSync(file, `${statements.slice(i, i + chunkSize).join("\n")}\n`, {
        mode: 0o600,
      });
      files.push(file);
    }
    return files;
  };

  const buildInserts = (table, cols, orderBy = "id") => {
    const rows = db
      .prepare(`SELECT ${cols.join(", ")} FROM ${table} ORDER BY ${orderBy}`)
      .all();
    return rows.map(
      (r) =>
        `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => sqlQuote(r[c])).join(", ")});`,
    );
  };

  const generated = [];
  const metaStmts = [
    ...buildInserts("clients", [
      "id",
      "name",
      "showroom_name",
      "phone",
      "address",
      "created_at",
    ]),
    ...buildInserts("allocation_configs", [
      "id",
      "branch_id",
      "period",
      "definition",
      "revision",
      "updated_by",
      "updated_at",
    ]),
    ...buildInserts("monthly_closings", [
      "id",
      "branch_id",
      "branch_name_snapshot",
      "detail_snapshot_version",
      "period",
      "total_jobs",
      "total_income",
      "total_expense",
      "net_profit",
      "closed_by",
      "closed_at",
    ]),
    ...buildInserts(
      "allocation_snapshots",
      [
        "closing_id",
        "definition",
        "result",
        "version",
        "config_id",
        "config_period",
        "config_revision",
      ],
      "closing_id",
    ),
    ...db
      .prepare("SELECT id, start_period FROM automatic_closing_config")
      .all()
      .map(
        (r) =>
          `INSERT OR REPLACE INTO automatic_closing_config (id, start_period) VALUES (${r.id}, ${sqlQuote(r.start_period)});`,
      ),
  ];
  generated.push(...writeChunks("01-master-and-closings", metaStmts));

  generated.push(
    ...writeChunks(
      "02-work-orders",
      buildInserts("work_orders", [
        "id",
        "branch_id",
        "client_id",
        "created_by",
        "request_key",
        "request_hash",
        "assigned_to",
        "closing_id",
        "plate_number",
        "vehicle_info",
        "description",
        "total_amount",
        "payment_status",
        "closing_payment_status",
        "work_status",
        "reject_reason",
        "completed_at",
        "created_at",
        "updated_at",
      ]),
    ),
  );

  generated.push(
    ...writeChunks(
      "03-expenses",
      buildInserts("expenses", [
        "id",
        "branch_id",
        "created_by",
        "request_key",
        "request_hash",
        "work_order_id",
        "closing_id",
        "type",
        "title",
        "amount",
        "notes",
        "category",
        "transaction_date",
        "receipt_key",
        "closing_client_name",
        "closing_showroom_name",
        "closing_plate_number",
        "closing_vehicle_info",
        "created_at",
      ]),
    ),
  );

  const closingDetailStmts = [
    ...buildInserts(
      "closing_work_order_snapshots",
      [
        "work_order_id",
        "closing_id",
        "client_id",
        "client_name",
        "showroom_name",
        "plate_number",
        "vehicle_info",
        "description",
        "completed_at",
        "amount",
        "payment_status",
      ],
      "work_order_id",
    ),
    ...buildInserts("audit_logs", [
      "id",
      "user_id",
      "action",
      "entity",
      "entity_id",
      "payload",
      "created_at",
    ]),
  ];
  generated.push(...writeChunks("04-closing-snapshots-and-audit", closingDetailStmts));
  return generated;
}

function printReport(config, plan) {
  console.log("=== DRY-RUN AUDIT MIGRASI SPREADSHEET ===");
  console.log(
    `Base price: Rp${config.basePrice.toLocaleString("id-ID")} | Open period: ${config.currentOpenPeriod} | Unique customers (case-insensitive): ${plan.canonicalCustomers.size} (merged ${plan.multiVariantCustomers} case-variant groups)`,
  );

  let grandJobs = 0;
  let grandCash = 0;
  let grandReceivables = 0;
  let grandReceivablesCount = 0;

  for (const bp of plan.branchPlans) {
    console.log(`\n--- CABANG: ${bp.branchName} (id=${bp.branchId}) ---`);
    console.log(
      `Periode: ${bp.periods[0]} .. ${bp.periods.at(-1)} (${bp.periods.length} bulan; bulan tanpa sheet: ${bp.missingSheets.join(", ") || "-"})`,
    );
    const byMonth = new Map();
    const ensure = (p) => {
      if (!byMonth.has(p)) {
        byMonth.set(p, {
          jobs: 0,
          log: 0,
          sum: 0,
          lunas: 0,
          hutang: 0,
          na: 0,
          woCash: 0,
          adjCash: 0,
          recRp: 0,
        });
      }
      return byMonth.get(p);
    };
    for (const p of bp.periods) ensure(p);
    const workerCounts = new Map();
    for (const w of bp.workOrders) {
      const m = ensure(w.dateJakarta.slice(0, 7));
      m.jobs++;
      if (w.source === "log") m.log++;
      else m.sum++;
      if (w.paymentStatus === "LUNAS") {
        m.lunas++;
        m.woCash += w.totalAmount;
      } else {
        if (w.paymentStatus === "HUTANG") m.hutang++;
        else m.na++;
        m.recRp += w.totalAmount;
      }
      const wk = w.assignedUsername ?? "(tanpa pekerja)";
      workerCounts.set(wk, (workerCounts.get(wk) ?? 0) + 1);
    }
    for (const adj of bp.adjustments) {
      const m = ensure(adj.dateJakarta.slice(0, 7));
      m.adjCash += adj.amount;
    }

    let bJobs = 0;
    let bCash = 0;
    let bRec = 0;
    let bRecCnt = 0;
    for (const p of bp.periods) {
      const s = byMonth.get(p);
      const cash = s.woCash + s.adjCash;
      bJobs += s.jobs;
      bCash += cash;
      bRec += s.recRp;
      bRecCnt += s.hutang + s.na;
      const closedTag = p < config.currentOpenPeriod ? "CLOSE" : "OPEN ";
      console.log(
        `  ${p} [${closedTag}] | jobs=${String(s.jobs).padStart(3)} (log=${String(s.log).padStart(3)}, sum=${String(s.sum).padStart(3)}) | LUNAS=${String(s.lunas).padStart(3)} HUTANG=${String(s.hutang).padStart(2)} NA=${String(s.na).padStart(2)} | kas=Rp${cash.toLocaleString("id-ID").padStart(10)} (adj=+${s.adjCash.toLocaleString("id-ID")}) | piutang=Rp${s.recRp.toLocaleString("id-ID")}`,
      );
      if (bp.allocations.size > 0) {
        // Preview allocation if configured for <= p
        const cfgPeriod = [...bp.allocations.keys()]
          .filter((k) => k <= p)
          .sort()
          .at(-1);
        if (cfgPeriod) {
          const incMap = new Map();
          const jobMap = new Map();
          for (const w of bp.workOrders) {
            if (w.dateJakarta.slice(0, 7) !== p) continue;
            jobMap.set(w.dateJakarta, (jobMap.get(w.dateJakarta) ?? 0) + 1);
            if (w.paymentStatus === "LUNAS")
              incMap.set(
                w.dateJakarta,
                (incMap.get(w.dateJakarta) ?? 0) + w.totalAmount,
              );
          }
          for (const adj of bp.adjustments) {
            if (adj.dateJakarta.slice(0, 7) !== p) continue;
            incMap.set(
              adj.dateJakarta,
              (incMap.get(adj.dateJakarta) ?? 0) + adj.amount,
            );
          }
          const alloc = calculateAllocationPeriod(
            p,
            bp.allocations.get(cfgPeriod),
            incMap,
            jobMap,
          );
          console.log(
            `    Alokasi (cfg ${cfgPeriod}): ${JSON.stringify(alloc.totals.columns)}`,
          );
        }
      }
    }
    console.log(
      `  TOTAL ${bp.branchName}: jobs=${bJobs} | kas=Rp${bCash.toLocaleString("id-ID")} | piutang=${bRecCnt} WO (Rp${bRec.toLocaleString("id-ID")})`,
    );
    console.log(
      `  Pekerja: ${[...workerCounts.entries()].map(([k, v]) => `${k}=${v}`).join(", ")}`,
    );
    console.log(
      `  Rekonsiliasi >= logStartDate: Sheet>Log=${bp.sheetGtLog.length} hari | Log>Sheet=${bp.logGtSheet.length} hari (${bp.logGtSheet.map((x) => `${x.date}:${x.log}/${x.sheet}`).join(", ") || "-"})`,
    );

    grandJobs += bJobs;
    grandCash += bCash;
    grandReceivables += bRec;
    grandReceivablesCount += bRecCnt;
  }

  console.log("\n=== TOTAL GABUNGAN 3 CABANG ===");
  console.log(
    `Total pekerjaan: ${grandJobs} | Total kas masuk: Rp${grandCash.toLocaleString("id-ID")} | Piutang terbuka: ${grandReceivablesCount} WO (Rp${grandReceivables.toLocaleString("id-ID")})`,
  );
}

// --- CLI Entrypoint ---
const args = process.argv.slice(2);
const mode = args.includes("--apply-local")
  ? "apply-local"
  : args.includes("--export-sql")
    ? "export-sql"
    : "dry-run";
const configArgIdx = args.indexOf("--config");
const configPath =
  configArgIdx !== -1 && args[configArgIdx + 1]
    ? resolve(process.cwd(), args[configArgIdx + 1])
    : defaultConfigPath;

const config = JSON.parse(readFileSync(configPath, "utf8"));
const localDbPath = findLocalD1SqlitePath();
const localDbRead = new DatabaseSync(localDbPath, { readOnly: true });
let plan;
let master;
try {
  master = loadMasterMaps(localDbRead, config);
  plan = buildMigrationPlan(config, master);
} finally {
  localDbRead.close();
}

printReport(config, plan);

if (mode === "apply-local") {
  const db = new DatabaseSync(localDbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("BEGIN");
  try {
    const res = applyPlanToDatabase(db, config, master, plan);
    db.exec("COMMIT");
    console.log(
      `\n[apply-local] Selesai: +${res.insertedWos} WO, +${res.insertedExpenses} transaksi kas, FK check OK.`,
    );
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  } finally {
    db.close();
  }
} else if (mode === "export-sql") {
  const bootstrapPath = resolve(apiDir, ".private/bootstrap.sql");
  if (!existsSync(bootstrapPath))
    throw new Error("Jalankan db:export-bootstrap terlebih dahulu.");
  const tmpSqlite = resolve(apiDir, ".private/tmp-migration.sqlite");
  rmSync(tmpSqlite, { force: true });
  const db = new DatabaseSync(tmpSqlite);
  try {
    db.exec("PRAGMA foreign_keys = ON;");
    const drizzleDir = resolve(apiDir, "drizzle");
    const migrationFiles = readdirSync(drizzleDir)
      .filter((f) => /^\d+.*\.sql$/.test(f))
      .sort();
    for (const mf of migrationFiles) {
      db.exec(readFileSync(resolve(drizzleDir, mf), "utf8"));
    }
    db.exec(readFileSync(bootstrapPath, "utf8"));
    const stageMaster = loadMasterMaps(db, config);
    const stagePlan = buildMigrationPlan(config, stageMaster);
    db.exec("BEGIN");
    applyPlanToDatabase(db, config, stageMaster, stagePlan);
    db.exec("COMMIT");
    const files = exportChunkedSql(
      db,
      resolve(apiDir, ".private/migration-sql"),
    );
    console.log(
      `\n[export-sql] Berhasil membuat ${files.length} file SQL di ${resolve(apiDir, ".private/migration-sql")}:`,
    );
    for (const f of files) console.log(`  - ${f}`);
  } finally {
    db.close();
    rmSync(tmpSqlite, { force: true });
  }
}
