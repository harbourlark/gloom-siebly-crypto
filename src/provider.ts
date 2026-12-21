import { createProviderMiss } from "gloomberb/market-data";
import type { AssetDataProvider } from "gloomberb/types/data-provider";
import type { Quote, TickerFinancials, PricePoint } from "gloomberb/types/financials";
import type { InstrumentSearchResult } from "gloomberb/types/instrument";
import { ADAPTERS } from "./exchanges.ts";
import { exchangeFromCode, parseSymbol } from "./symbols.ts";
import { EXCHANGES, EXCHANGE_IDS, type Candle, type ExchangeId, type PerpTicker } from "./types.ts";

export const PROVIDER_ID = "siebly-crypto";
export const DEFAULT_EXCHANGE: ExchangeId = "binance";

const COMMON_BASES = ["BTC", "ETH", "SOL", "XRP", "DOGE", "BNB", "ADA", "AVAX", "LINK", "HYPE", "SUI", "LTC", "DOT", "TRX", "TON"];

function miss(message: string): never {
  throw createProviderMiss(message, message);
}

/** Resolves a Gloom ticker plus optional exchange argument to a venue and base asset. */
export function resolveRequest(ticker: string, exchange?: string): { base: string; exchange: ExchangeId } | null {
  const venueFromArg = exchangeFromCode(exchange);
  if (exchange && !venueFromArg) return null;
  try {
    const parsed = parseSymbol(ticker, venueFromArg);
    const venue = parsed.exchange ?? venueFromArg;
    if (!venue && !looksLikeCrypto(ticker)) return null;
    return { base: parsed.base, exchange: venue ?? DEFAULT_EXCHANGE };
  } catch {
    return null;
  }
}

function looksLikeCrypto(ticker: string): boolean {
  const t = ticker.trim().toUpperCase();
  if (t.includes(":")) return parseSymbolSafe(t);
  if (/^[A-Z0-9]{1,15}[-/]?(USDT|USDC|USD)(-PERP|-SWAP)?$/.test(t)) return true;
  return COMMON_BASES.includes(t.replace(/^$/, ""));
}

function parseSymbolSafe(t: string): boolean {
  try {
    return parseSymbol(t).exchange !== undefined;
  } catch {
    return false;
  }
}

export function tickerToQuote(t: PerpTicker, requestedSymbol: string): Quote {
  const info = EXCHANGES[t.exchange];
  const previous = t.open24h;
  const change = previous !== undefined ? t.last - previous : t.change24hPct !== undefined ? t.last - t.last / (1 + t.change24hPct / 100) : 0;
  const changePercent = t.change24hPct ?? (previous ? (change / previous) * 100 : 0);
  const quote: Quote = {
    symbol: requestedSymbol,
    name: `${t.symbol} perpetual (${info.name})`,
    instrumentType: "CRYPTOCURRENCY",
    providerId: PROVIDER_ID,
    exchangeName: info.code,
    listingExchangeName: info.code,
    currency: info.quoteCurrency,
    price: t.last,
    change,
    changePercent,
    changeBasis: "24h",
    statsBasis: "exchange",
    lastUpdated: t.time,
    retrievedAt: Date.now(),
    dataSource: "live",
    delivery: "poll",
  };
  if (previous !== undefined) quote.previousClose = previous;
  if (t.high24h !== undefined) quote.high = t.high24h;
  if (t.low24h !== undefined) quote.low = t.low24h;
  if (t.volume24hBase !== undefined) quote.volume = t.volume24hBase;
  if (t.bid !== undefined) quote.bid = t.bid;
  if (t.ask !== undefined) quote.ask = t.ask;
  return quote;
}

const RANGE_HOURS: Record<string, number> = { "1D": 24, "1W": 168, "1M": 720, "3M": 2160, "6M": 4320, "1Y": 8760, "5Y": 43800, ALL: 43800 };

function candlesToPoints(candles: readonly Candle[]): PricePoint[] {
  return candles
    .filter((c) => Number.isFinite(c.close))
    .map((c) => ({ date: new Date(c.time), open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
}

export function createSieblyCryptoProvider(): AssetDataProvider {
  return {
    id: PROVIDER_ID,
    name: "Siebly Crypto",
    // Ahead of Gloom Cloud (100) only for requests this provider claims.
    priority: 60,

    canProvide(ticker, exchange) {
      return resolveRequest(ticker, exchange) !== null;
    },

    async getQuote(ticker, exchange) {
      const request = resolveRequest(ticker, exchange);
      if (!request) return miss(`Siebly Crypto does not cover ${ticker}${exchange ? `:${exchange}` : ""}.`);
      try {
        const t = await ADAPTERS[request.exchange].getTicker(request.base);
        return tickerToQuote(t, ticker);
      } catch (error) {
        return miss(`${EXCHANGES[request.exchange].name} has no live perpetual quote for ${request.base}: ${error instanceof Error ? error.message : String(error)}`);
      }
    },

    async getTickerFinancials(ticker): Promise<TickerFinancials> {
      return miss(`Siebly Crypto serves perpetual futures quotes, not company financials (${ticker}).`);
    },

    async getExchangeRate(currency) {
      return miss(`Siebly Crypto does not serve FX rates (${currency}).`);
    },

    async getArticleSummary() {
      return null;
    },

    async search(query) {
      const q = query.trim().toUpperCase().replace(/^$/, "");
      if (!q) return [];
      let base: string;
      try {
        base = parseSymbol(q).base;
      } catch {
        return [];
      }
      if (!COMMON_BASES.some((b) => b.startsWith(base)) && !/PERP|USDT|USD/.test(q)) return [];
      return EXCHANGE_IDS.map((id): InstrumentSearchResult => ({
        providerId: PROVIDER_ID,
        symbol: base,
        name: `${base} perpetual (${EXCHANGES[id].name})`,
        exchange: EXCHANGES[id].code,
        type: "CRYPTOCURRENCY",
        currency: EXCHANGES[id].quoteCurrency,
      }));
    },

    async getPriceHistory(ticker, exchange, range) {
      const request = resolveRequest(ticker, exchange);
      if (!request) return miss(`Siebly Crypto does not cover ${ticker}.`);
      const hours = Math.min(RANGE_HOURS[range] ?? 168, 1000);
      const candles = await ADAPTERS[request.exchange].getHourlyCandles(request.base, hours);
      if (candles.length === 0) return miss(`No hourly candles from ${EXCHANGES[request.exchange].name} for ${request.base}.`);
      return candlesToPoints(candles);
    },
  };
}
