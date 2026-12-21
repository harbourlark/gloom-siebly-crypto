export function formatPrice(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "--";
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8;
  return value.toLocaleString("en-GB", { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits });
}

export function formatSize(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "--";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(value / 1000).toFixed(1)}k`;
  return value.toLocaleString("en-GB", { maximumFractionDigits: abs >= 100 ? 1 : 4 });
}

export function formatPct(value: number | undefined, digits = 2): string {
  if (value === undefined || !Number.isFinite(value)) return "--";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

export function formatRatePct(rate: number | undefined): string {
  if (rate === undefined || !Number.isFinite(rate)) return "--";
  return `${rate > 0 ? "+" : ""}${(rate * 100).toFixed(4)}%`;
}

export function formatBps(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return "--";
  return `${value.toFixed(2)} bp`;
}

export function formatTimeUtc(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return "--";
  return `${new Date(ms).toISOString().slice(11, 19)} UTC`;
}

export function pad(text: string, width: number, align: "left" | "right" = "left"): string {
  if (text.length >= width) return text;
  const fill = " ".repeat(width - text.length);
  return align === "right" ? fill + text : text + fill;
}

/** Fixed-width text table for terminal panes. */
export function textTable(headers: readonly string[], rows: readonly (readonly string[])[], aligns: readonly ("left" | "right")[] = []): string[] {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (cells: readonly string[]) => cells.map((c, i) => pad(c ?? "", widths[i] ?? 0, aligns[i] ?? "left")).join("  ").trimEnd();
  return [line(headers), ...rows.map(line)];
}
