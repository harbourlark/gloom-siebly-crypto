import { ADAPTERS } from "./exchanges.ts";
import { EXCHANGE_IDS, type ExchangeFailure, type ExchangeId, type FundingRate, type OrderBook, type PerpTicker } from "./types.ts";
import { errorMessage } from "./util.ts";

export interface Settled<T> {
  rows: T[];
  errors: ExchangeFailure[];
}

export function resolveExchanges(ids?: readonly ExchangeId[]): ExchangeId[] {
  return ids && ids.length > 0 ? [...ids] : [...EXCHANGE_IDS];
}

async function settleAcross<T>(exchanges: readonly ExchangeId[], load: (id: ExchangeId) => Promise<T | T[] | null>): Promise<Settled<T>> {
  const results = await Promise.allSettled(exchanges.map((id) => load(id)));
  const rows: T[] = [];
  const errors: ExchangeFailure[] = [];
  results.forEach((result, index) => {
    const exchange = exchanges[index]!;
    if (result.status === "rejected") {
      errors.push({ exchange, message: errorMessage(result.reason) });
      return;
    }
    const value = result.value;
    if (value === null) return;
    if (Array.isArray(value)) rows.push(...value);
    else rows.push(value);
  });
  return { rows, errors };
}

/** Perpetual tickers for one base asset on each venue. Venues that fail are reported, not thrown. */
export function getTickers(base: string, exchanges?: readonly ExchangeId[]): Promise<Settled<PerpTicker>> {
  return settleAcross(resolveExchanges(exchanges), (id) => ADAPTERS[id].getTicker(base));
}

export function getOrderBooks(base: string, depth: number, exchanges?: readonly ExchangeId[]): Promise<Settled<OrderBook>> {
  return settleAcross(resolveExchanges(exchanges), (id) => ADAPTERS[id].getOrderBook(base, depth));
}

export function getFundingRates(bases: readonly string[], exchanges?: readonly ExchangeId[]): Promise<Settled<FundingRate>> {
  return settleAcross(resolveExchanges(exchanges), (id) => ADAPTERS[id].getFunding(bases));
}

export interface BookSummary {
  bestBid?: number;
  bestAsk?: number;
  mid?: number;
  spread?: number;
  spreadBps?: number;
  bidDepth: number;
  askDepth: number;
  /** (bidDepth - askDepth) / (bidDepth + askDepth), from -1 to 1. */
  imbalance?: number;
}

export function summariseBook(book: OrderBook): BookSummary {
  const bestBid = book.bids[0]?.[0];
  const bestAsk = book.asks[0]?.[0];
  const bidDepth = book.bids.reduce((sum, [, size]) => sum + size, 0);
  const askDepth = book.asks.reduce((sum, [, size]) => sum + size, 0);
  const summary: BookSummary = { bestBid, bestAsk, bidDepth, askDepth };
  if (bestBid !== undefined && bestAsk !== undefined) {
    summary.mid = (bestBid + bestAsk) / 2;
    summary.spread = bestAsk - bestBid;
    if (summary.mid > 0) summary.spreadBps = (summary.spread / summary.mid) * 10_000;
  }
  if (bidDepth + askDepth > 0) summary.imbalance = (bidDepth - askDepth) / (bidDepth + askDepth);
  return summary;
}

export interface PriceComparison {
  count: number;
  median?: number;
  lowest?: PerpTicker;
  highest?: PerpTicker;
  /** highest.last - lowest.last, in quote currency. */
  spread?: number;
  spreadBps?: number;
}

export function comparePrices(tickers: readonly PerpTicker[]): PriceComparison {
  const valid = tickers.filter((t) => Number.isFinite(t.last) && t.last > 0);
  if (valid.length === 0) return { count: 0 };
  const sorted = [...valid].sort((a, b) => a.last - b.last);
  const lowest = sorted[0]!;
  const highest = sorted[sorted.length - 1]!;
  const midIndex = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[midIndex]!.last : (sorted[midIndex - 1]!.last + sorted[midIndex]!.last) / 2;
  const spread = highest.last - lowest.last;
  return { count: valid.length, median, lowest, highest, spread, spreadBps: median > 0 ? (spread / median) * 10_000 : undefined };
}
