import { useCallback, useEffect, useState } from "react";
import { Box, ScrollBox, Text } from "gloomberb/ui";
import { colors } from "gloomberb/theme";
import type { PaneProps } from "gloomberb/types/plugin";
import { formatBps, formatPct, formatPrice, formatRatePct, formatSize, formatTimeUtc, textTable } from "./src/format.ts";
import { comparePrices, getFundingRates, getOrderBooks, getTickers, summariseBook } from "./src/market.ts";
import { EXCHANGES, type ExchangeFailure } from "./src/types.ts";

const REFRESH_MS = 15_000;
const WATCHLIST = ["BTC", "ETH", "SOL"];

interface Loaded<T> {
  data: T | null;
  errors: ExchangeFailure[];
  loading: boolean;
  updatedAt?: number;
  fatal?: string;
}

function useLiveData<T>(load: () => Promise<{ rows: T; errors: ExchangeFailure[] }>): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ data: null, errors: [], loading: true });
  const run = useCallback(async () => {
    try {
      const result = await load();
      setState({ data: result.rows, errors: result.errors, loading: false, updatedAt: Date.now() });
    } catch (error) {
      setState((prev) => ({ ...prev, loading: false, fatal: error instanceof Error ? error.message : String(error) }));
    }
  }, [load]);
  useEffect(() => {
    void run();
    const timer = setInterval(() => void run(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [run]);
  return state;
}

function Frame({ title, width, height, status, lines, errors }: { title: string; width: number; height: number; status: string; lines: { text: string; color?: string }[]; errors: string[] }) {
  return (
    <Box width={width} height={height} flexDirection="column" paddingX={1}>
      <Box flexDirection="row" justifyContent="space-between">
        <Text fg={colors.text}>{title}</Text>
        <Text fg={colors.neutral}>{status}</Text>
      </Box>
      <ScrollBox flexGrow={1}>
        {lines.map((line, index) => (
          <Text key={index} fg={line.color ?? colors.text}>{line.text}</Text>
        ))}
        {errors.map((error, index) => (
          <Text key={"e" + index} fg={colors.warning}>{error}</Text>
        ))}
      </ScrollBox>
    </Box>
  );
}

function statusText<T>(state: Loaded<T>): string {
  if (state.loading && !state.data) return "loading...";
  if (state.fatal) return "error: " + state.fatal;
  return state.updatedAt ? "updated " + formatTimeUtc(state.updatedAt) : "";
}

function pctColor(value: number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value > 0 ? colors.positive : value < 0 ? colors.negative : undefined;
}

export function CryptoPricesPane({ width, height }: PaneProps) {
  const load = useCallback(async () => {
    const results = await Promise.all(WATCHLIST.map((base) => getTickers(base)));
    return {
      rows: WATCHLIST.map((base, i) => ({ base, ...results[i]! })),
      errors: results.flatMap((r) => r.errors),
    };
  }, []);
  const state = useLiveData(load);
  const lines: { text: string; color?: string }[] = [];
  for (const group of state.data ?? []) {
    const comparison = comparePrices(group.rows);
    lines.push({ text: group.base + " perpetual" + (comparison.median ? "  median " + formatPrice(comparison.median) : "") + (comparison.spreadBps !== undefined ? "  venue spread " + formatBps(comparison.spreadBps) : "") });
    const table = textTable(
      ["Exchange", "Last", "24h", "Bid", "Ask", "Funding"],
      [...group.rows].sort((a, b) => a.exchange.localeCompare(b.exchange)).map((t) => [
        EXCHANGES[t.exchange].name,
        formatPrice(t.last),
        formatPct(t.change24hPct),
        formatPrice(t.bid),
        formatPrice(t.ask),
        formatRatePct(t.fundingRate),
      ]),
      ["left", "right", "right", "right", "right", "right"],
    );
    table.forEach((text, i) => lines.push({ text: "  " + text, color: i === 0 ? colors.neutral : undefined }));
    lines.push({ text: "" });
  }
  const errors = [...new Map(state.errors.map((e) => [e.exchange, EXCHANGES[e.exchange].name + ": " + e.message])).values()];
  return <Frame title="Siebly Crypto Prices" width={width} height={height} status={statusText(state)} lines={lines} errors={errors} />;
}

export function CryptoOrderBookPane({ width, height }: PaneProps) {
  const load = useCallback(() => getOrderBooks("BTC", 8), []);
  const state = useLiveData(load);
  const lines: { text: string; color?: string }[] = [];
  const books = [...(state.data ?? [])].sort((a, b) => (summariseBook(a).spreadBps ?? Infinity) - (summariseBook(b).spreadBps ?? Infinity));
  const summary = textTable(
    ["Exchange", "Best bid", "Best ask", "Spread", "Bid size", "Ask size", "Imbalance"],
    books.map((book) => {
      const s = summariseBook(book);
      return [EXCHANGES[book.exchange].name, formatPrice(s.bestBid), formatPrice(s.bestAsk), formatBps(s.spreadBps), formatSize(s.bidDepth), formatSize(s.askDepth), s.imbalance === undefined ? "--" : s.imbalance.toFixed(2)];
    }),
    ["left", "right", "right", "right", "right", "right", "right"],
  );
  summary.forEach((text, i) => lines.push({ text, color: i === 0 ? colors.neutral : undefined }));
  for (const book of books) {
    lines.push({ text: "" });
    lines.push({ text: EXCHANGES[book.exchange].name + " " + book.contract });
    const depth = Math.max(book.bids.length, book.asks.length);
    for (let i = 0; i < depth; i++) {
      const bid = book.bids[i];
      const ask = book.asks[i];
      lines.push({ text: "  " + (bid ? formatSize(bid[1]).padStart(10) + " " + formatPrice(bid[0]).padStart(12) : "".padStart(23)) + "  |  " + (ask ? formatPrice(ask[0]).padEnd(12) + " " + formatSize(ask[1]) : "") });
    }
  }
  return <Frame title="Siebly Crypto Order Books: BTC perpetual" width={width} height={height} status={statusText(state)} lines={lines} errors={state.errors.map((e) => EXCHANGES[e.exchange].name + ": " + e.message)} />;
}

export function CryptoFundingPane({ width, height }: PaneProps) {
  const load = useCallback(() => getFundingRates(WATCHLIST), []);
  const state = useLiveData(load);
  const lines: { text: string; color?: string }[] = [];
  for (const base of WATCHLIST) {
    const rows = (state.data ?? []).filter((r) => r.symbol === base).sort((a, b) => b.annualisedPct - a.annualisedPct);
    if (rows.length === 0) continue;
    lines.push({ text: base + " perpetual funding" });
    const table = textTable(
      ["Exchange", "Rate", "Interval", "Annualised", "Mark"],
      rows.map((r) => [EXCHANGES[r.exchange].name, formatRatePct(r.fundingRate), r.intervalHours + "h", formatPct(r.annualisedPct), formatPrice(r.markPrice)]),
      ["left", "right", "right", "right", "right"],
    );
    table.forEach((text, i) => lines.push({ text: "  " + text, color: i === 0 ? colors.neutral : pctColor(rows[i - 1]?.annualisedPct) }));
    lines.push({ text: "" });
  }
  lines.push({ text: "Annualised figures scale each settlement interval to a year. They are not forecasts.", color: colors.neutral });
  return <Frame title="Siebly Crypto Funding" width={width} height={height} status={statusText(state)} lines={lines} errors={state.errors.map((e) => EXCHANGES[e.exchange].name + ": " + e.message)} />;
}
