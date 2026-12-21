import { describe, expect, test } from "bun:test";
import { comparePrices, summariseBook } from "../src/market.ts";
import { annualisePct, normaliseBook, TtlCache } from "../src/util.ts";
import { formatPct, formatPrice, formatRatePct, textTable } from "../src/format.ts";
import type { PerpTicker } from "../src/types.ts";

describe("normaliseBook", () => {
  test("handles arrays, Gate objects, Coinbase objects and Hyperliquid objects", () => {
    expect(normaliseBook([["100", "2"], ["101", "1"]], [["102", "3"]], 5).bids).toEqual([[101, 1], [100, 2]]);
    expect(normaliseBook([{ p: "10", s: -4 }], [{ p: "11", s: 5 }], 5)).toEqual({ bids: [[10, 4]], asks: [[11, 5]] });
    expect(normaliseBook([{ price: "10", size: "1" }], [{ price: "11", size: "2" }], 5)).toEqual({ bids: [[10, 1]], asks: [[11, 2]] });
    expect(normaliseBook([{ px: "10", sz: "1", n: 2 }], [{ px: "11", sz: "2", n: 1 }], 5)).toEqual({ bids: [[10, 1]], asks: [[11, 2]] });
  });

  test("sorts Kraken-style ascending bids and trims to depth", () => {
    const book = normaliseBook([[1, 1], [99, 1], [100, 1], [98, 1]], [[103, 1], [101, 1], [102, 1]], 2);
    expect(book.bids).toEqual([[100, 1], [99, 1]]);
    expect(book.asks).toEqual([[101, 1], [102, 1]]);
  });

  test("drops malformed levels", () => {
    expect(normaliseBook([["x", "1"], null, ["5", "1"]], undefined, 5)).toEqual({ bids: [[5, 1]], asks: [] });
  });
});

describe("summariseBook", () => {
  test("computes spread in bp and depth imbalance", () => {
    const s = summariseBook({ exchange: "binance", symbol: "BTC", contract: "BTCUSDT", bids: [[100, 3]], asks: [[101, 1]], time: 0 });
    expect(s.mid).toBe(100.5);
    expect(s.spread).toBe(1);
    expect(s.spreadBps).toBeCloseTo(99.502, 2);
    expect(s.imbalance).toBeCloseTo(0.5, 6);
  });
});

function ticker(exchange: PerpTicker["exchange"], last: number): PerpTicker {
  return { exchange, symbol: "BTC", contract: "x", last, fundingIntervalHours: 8, time: 0 };
}

describe("comparePrices", () => {
  test("finds median, lowest, highest and spread", () => {
    const c = comparePrices([ticker("binance", 100), ticker("bybit", 102), ticker("okx", 101)]);
    expect(c.count).toBe(3);
    expect(c.median).toBe(101);
    expect(c.lowest?.exchange).toBe("binance");
    expect(c.highest?.exchange).toBe("bybit");
    expect(c.spread).toBe(2);
  });

  test("ignores invalid prices", () => {
    expect(comparePrices([ticker("binance", Number.NaN)]).count).toBe(0);
  });
});

describe("formatting and caching", () => {
  test("annualises by settlement interval", () => {
    expect(annualisePct(0.0001, 8)).toBeCloseTo(10.95, 6);
    expect(annualisePct(0.0000125, 1)).toBeCloseTo(10.95, 6);
  });

  test("formats numbers for panes", () => {
    expect(formatPrice(undefined)).toBe("--");
    expect(formatPrice(45062.5)).toBe("45,062.50");
    expect(formatPct(-3.1234)).toBe("-3.12%");
    expect(formatRatePct(0.0001)).toBe("+0.0100%");
    expect(textTable(["A", "BB"], [["ccc", "d"]])).toEqual(["A    BB", "ccc  d"]);
  });

  test("TtlCache shares one load inside the ttl and retries after failure", async () => {
    let now = 0;
    const cache = new TtlCache<number>(100, () => now);
    let calls = 0;
    const load = async () => ++calls;
    expect(await cache.get("k", load)).toBe(1);
    now = 50;
    expect(await cache.get("k", load)).toBe(1);
    now = 200;
    expect(await cache.get("k", load)).toBe(2);
    await expect(cache.get("bad", async () => { throw new Error("nope"); })).rejects.toThrow("nope");
    expect(await cache.get("bad", async () => 42)).toBe(42);
  });
});
