import type {
  HeadlessPaneContext,
  HeadlessPaneDefinition,
  HeadlessPaneLoadArgs,
  HeadlessRowsResult,
} from "gloomberb/types/plugin";
import { formatBps, formatPct, formatPrice, formatRatePct, formatSize, formatTimeUtc } from "./format.ts";
import { comparePrices, getFundingRates, getOrderBooks, getTickers, summariseBook } from "./market.ts";
import { parseExchange, parseSymbol } from "./symbols.ts";
import { EXCHANGES, EXCHANGE_IDS, isExchangeId, type ExchangeId } from "./types.ts";

export type CryptoView = "prices" | "book" | "funding";

export const DEFAULT_SYMBOLS = ["BTC", "ETH", "SOL"] as const;

export function parseView(value: unknown): CryptoView {
  return value === "book" || value === "funding" ? value : "prices";
}

export function parseExchangeList(value: unknown): ExchangeId[] | undefined {
  if (typeof value !== "string" || !value.trim() || value.trim().toLowerCase() === "all") return undefined;
  const ids = value.split(",").map((part) => parseExchange(part)).filter((id): id is ExchangeId => id !== undefined);
  return ids.length > 0 ? [...new Set(ids)] : undefined;
}

export function parseBases(args: Pick<HeadlessPaneLoadArgs, "symbols" | "rawArgument">, view: CryptoView): string[] {
  const raw = args.symbols.length > 0 ? args.symbols : args.rawArgument.split(/[,\s]+/);
  const bases = raw.map((s) => s.trim()).filter(Boolean).map((s) => parseSymbol(s).base);
  if (bases.length === 0) return view === "book" ? ["BTC"] : [...DEFAULT_SYMBOLS];
  return view === "book" ? [bases[0]!] : [...new Set(bases)];
}

function clampDepth(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 10;
  return Math.min(50, Math.max(1, Math.round(n)));
}

function errorNote(errors: readonly { exchange: ExchangeId; message: string }[]): string[] {
  return errors.map((e) => `${EXCHANGES[e.exchange].name}: ${e.message}`);
}

export async function loadPrices(bases: readonly string[], exchanges?: readonly ExchangeId[]): Promise<HeadlessRowsResult> {
  const rows: HeadlessRowsResult["rows"] = [];
  const errors: string[] = [];
  for (const base of bases) {
    const { rows: tickers, errors: failures } = await getTickers(base, exchanges);
    const comparison = comparePrices(tickers);
    for (const t of tickers) {
      rows.push({
        symbol: base,
        exchange: EXCHANGES[t.exchange].name,
        contract: t.contract,
        last: t.last,
        change24hPct: t.change24hPct ?? null,
        bid: t.bid ?? null,
        ask: t.ask ?? null,
        markPrice: t.markPrice ?? null,
        indexPrice: t.indexPrice ?? null,
        fundingRate: t.fundingRate ?? null,
        vsMedianBps: comparison.median ? ((t.last - comparison.median) / comparison.median) * 10_000 : null,
        time: new Date(t.time).toISOString(),
      });
    }
    errors.push(...errorNote(failures));
  }
  return {
    columns: [
      { key: "symbol", header: "Symbol" },
      { key: "exchange", header: "Exchange" },
      { key: "contract", header: "Contract" },
      { key: "last", header: "Last", align: "right", format: (v) => formatPrice(typeof v === "number" ? v : undefined) },
      { key: "change24hPct", header: "24h %", align: "right", format: (v) => formatPct(typeof v === "number" ? v : undefined) },
      { key: "bid", header: "Bid", align: "right", format: (v) => formatPrice(typeof v === "number" ? v : undefined) },
      { key: "ask", header: "Ask", align: "right", format: (v) => formatPrice(typeof v === "number" ? v : undefined) },
      { key: "fundingRate", header: "Funding", align: "right", format: (v) => formatRatePct(typeof v === "number" ? v : undefined) },
      { key: "vsMedianBps", header: "vs median", align: "right", format: (v) => formatBps(typeof v === "number" ? v : undefined) },
    ],
    rows,
    empty: "No exchange returned a price.",
    ...(errors.length > 0 ? { errors } : {}),
    metadata: { view: "prices", symbols: [...bases], source: "Public perpetual futures market data via the Siebly TypeScript SDKs" },
  };
}

export async function loadBook(base: string, depth: number, exchanges?: readonly ExchangeId[]): Promise<HeadlessRowsResult> {
  const { rows: books, errors } = await getOrderBooks(base, depth, exchanges);
  const rows: HeadlessRowsResult["rows"] = [];
  for (const book of books) {
    const s = summariseBook(book);
    rows.push({
      exchange: EXCHANGES[book.exchange].name,
      contract: book.contract,
      bestBid: s.bestBid ?? null,
      bestAsk: s.bestAsk ?? null,
      spreadBps: s.spreadBps ?? null,
      bidDepth: s.bidDepth,
      askDepth: s.askDepth,
      imbalance: s.imbalance ?? null,
      levels: Math.max(book.bids.length, book.asks.length),
      bids: book.bids.map(([price, size]) => ({ price, size })),
      asks: book.asks.map(([price, size]) => ({ price, size })),
      time: new Date(book.time).toISOString(),
    });
  }
  rows.sort((a, b) => (typeof a.spreadBps === "number" ? a.spreadBps : Infinity) - (typeof b.spreadBps === "number" ? b.spreadBps : Infinity));
  const notes = errorNote(errors);
  return {
    columns: [
      { key: "exchange", header: "Exchange" },
      { key: "contract", header: "Contract" },
      { key: "bestBid", header: "Best bid", align: "right", format: (v) => formatPrice(typeof v === "number" ? v : undefined) },
      { key: "bestAsk", header: "Best ask", align: "right", format: (v) => formatPrice(typeof v === "number" ? v : undefined) },
      { key: "spreadBps", header: "Spread", align: "right", format: (v) => formatBps(typeof v === "number" ? v : undefined) },
      { key: "bidDepth", header: "Bid size", align: "right", format: (v) => formatSize(typeof v === "number" ? v : undefined) },
      { key: "askDepth", header: "Ask size", align: "right", format: (v) => formatSize(typeof v === "number" ? v : undefined) },
      { key: "imbalance", header: "Imbalance", align: "right", format: (v) => (typeof v === "number" ? v.toFixed(2) : "--") },
    ],
    rows,
    empty: `No exchange returned an order book for ${base}.`,
    ...(notes.length > 0 ? { errors: notes } : {}),
    metadata: { view: "book", symbol: base, depth, source: "Public perpetual futures order books via the Siebly TypeScript SDKs" },
  };
}

export async function loadFunding(bases: readonly string[], exchanges?: readonly ExchangeId[]): Promise<HeadlessRowsResult> {
  const { rows: rates, errors } = await getFundingRates(bases, exchanges);
  const rows = [...rates]
    .sort((a, b) => bases.indexOf(a.symbol) - bases.indexOf(b.symbol) || b.annualisedPct - a.annualisedPct)
    .map((r) => ({
      symbol: r.symbol,
      exchange: EXCHANGES[r.exchange].name,
      contract: r.contract,
      fundingRate: r.fundingRate,
      intervalHours: r.intervalHours,
      annualisedPct: r.annualisedPct,
      markPrice: r.markPrice ?? null,
      indexPrice: r.indexPrice ?? null,
      nextFunding: r.nextFundingTime ? formatTimeUtc(r.nextFundingTime) : null,
    }));
  const notes = errorNote(errors);
  return {
    columns: [
      { key: "symbol", header: "Symbol" },
      { key: "exchange", header: "Exchange" },
      { key: "contract", header: "Contract" },
      { key: "fundingRate", header: "Rate", align: "right", format: (v) => formatRatePct(typeof v === "number" ? v : undefined) },
      { key: "intervalHours", header: "Interval", align: "right", format: (v) => (typeof v === "number" ? `${v}h` : "--") },
      { key: "annualisedPct", header: "Annualised", align: "right", format: (v) => formatPct(typeof v === "number" ? v : undefined) },
      { key: "markPrice", header: "Mark", align: "right", format: (v) => formatPrice(typeof v === "number" ? v : undefined) },
      { key: "nextFunding", header: "Next" },
    ],
    rows,
    empty: "No exchange returned a funding rate.",
    ...(notes.length > 0 ? { errors: notes } : {}),
    metadata: {
      view: "funding",
      symbols: [...bases],
      note: "Annualised figures scale each venue's settlement interval to a year and are not forecasts.",
      source: "Public perpetual futures funding rates via the Siebly TypeScript SDKs",
    },
  };
}

export function createCryptoHeadless(view: CryptoView): HeadlessPaneDefinition<"rows"> {
  return {
    shape: "rows",
    description: view === "book"
      ? "Perpetual futures order books for one crypto symbol across up to 10 exchanges, with spread and depth imbalance."
      : view === "funding"
        ? "Current perpetual futures funding rates across up to 10 exchanges, with each rate annualised from its settlement interval."
        : "Live perpetual futures prices for crypto symbols across up to 10 exchanges.",
    argument: {
      kind: "free-text",
      placeholder: view === "book" ? "<symbol>" : "<symbols>",
      description: view === "book" ? "One crypto symbol, e.g. BTC or ETHUSDT." : "Crypto symbols separated by commas, e.g. BTC,ETH,SOL.",
      optional: true,
      examples: view === "book" ? ["BTC"] : ["BTC,ETH,SOL"],
    },
    options: [
      {
        key: "exchanges",
        description: `Comma-separated exchanges (${EXCHANGE_IDS.join(", ")}), or all.`,
        type: "string",
        defaultValue: "all",
      },
      ...(view === "book"
        ? [{ key: "depth", description: "Order book levels per side.", type: "integer" as const, defaultValue: 10, minimum: 1, maximum: 50 }]
        : []),
    ],
    freshness: { status: "live", source: "Exchange public APIs via Siebly SDKs" },
    describe: (args) => {
      const bases = parseBases(args, view);
      return view === "book" ? `Crypto order book | ${bases[0]}` : `Crypto ${view} | ${bases.join(", ")}`;
    },
    async load(args: HeadlessPaneLoadArgs, _ctx: HeadlessPaneContext) {
      const bases = parseBases(args, view);
      const exchanges = parseExchangeList(args.options.exchanges);
      if (view === "book") return loadBook(bases[0]!, clampDepth(args.options.depth), exchanges);
      if (view === "funding") return loadFunding(bases, exchanges);
      return loadPrices(bases, exchanges);
    },
  };
}

export const pricesHeadless = createCryptoHeadless("prices");
export const bookHeadless = createCryptoHeadless("book");
export const fundingHeadless = createCryptoHeadless("funding");

export { isExchangeId };
