export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

export function formatMonth(value: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function woClientTitle(wo: {
  clientName: string | null;
  showroomName: string | null;
}): string {
  const name = wo.clientName ?? "Tanpa client";
  return wo.showroomName ? `${name} — ${wo.showroomName}` : name;
}

export function clientLabel(client: {
  name: string;
  showroomName: string | null;
}): string {
  return client.showroomName
    ? `${client.name} (${client.showroomName})`
    : client.name;
}

export function formatPayload(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

/**
 * Parses ISO-8601, Postgres (`YYYY-MM-DD HH:mm:ss(.ffffff)+00`), or legacy SQLite
 * UTC timestamps into a valid `Date`, returning `null` if unparseable.
 */
export function parseTimestamp(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  let normalized = trimmed
    .replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T")
    .replace(/(\.\d{3})\d+/, "$1");

  if (/^\d{4}-\d{2}-\d{2}T/.test(normalized)) {
    if (/[+-]\d{2}$/.test(normalized)) {
      normalized = `${normalized}:00`;
    } else if (/([+-]\d{2})(\d{2})$/.test(normalized)) {
      normalized = normalized.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
    } else if (!/(?:[Zz]|[+-]\d{2}:\d{2})$/.test(normalized)) {
      normalized = `${normalized}Z`;
    }
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatJakartaDate(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

export function formatRecordedTime(value: string): string | null {
  const date = parseTimestamp(value);
  if (!date) return null;
  return date.toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatPhotoTimestamp(
  value: string | undefined,
): string | undefined {
  if (!value) return undefined;
  return formatRecordedTime(value) ?? value.slice(11, 16);
}

export function formatLocalDateTime(value: string): string {
  return formatDateTime(value);
}

/** Formats a date (`YYYY-MM-DD`) or timestamp in WIB as `Selasa, 17 Nov`. */
export function formatDayLabel(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });
  }

  const parsed = parseTimestamp(trimmed);
  if (parsed) {
    return parsed.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      weekday: "long",
      day: "numeric",
      month: "short",
    });
  }

  const [y, m, d] = trimmed.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

/** Formats a date (`YYYY-MM-DD`) or timestamp in WIB as `17 Nov 2026`. */
export function formatDate(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  const parsed = parseTimestamp(trimmed);
  if (parsed) {
    return parsed.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  const [y, m, d] = trimmed.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Formats an ISO / Postgres / SQLite timestamp in WIB (`Asia/Jakarta`). */
export function formatDateTime(value: string): string {
  const date = parseTimestamp(value);
  if (!date) return value;
  return date.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
