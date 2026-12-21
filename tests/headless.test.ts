import { describe, expect, test } from "bun:test";
import type { HeadlessPaneLoadArgs } from "gloomberb/types/plugin";
import { bookHeadless, fundingHeadless, parseBases, parseExchangeList, parseView, pricesHeadless } from "../src/headless.ts";
import { resolveRequest, tickerToQuote } from "../src/provider.ts";
import sieblyCryptoPlugin from "../index.tsx";

const args = (rawArgument: string, symbols: string[] = [], options: Record<string, string | number | boolean> = {}): HeadlessPaneLoadArgs => ({ rawArgument, argument: symbols.length ? symbols : null, symbols, options });

describe("headless arguments", () => {
  test("defaults to BTC, ETH and SOL for prices and funding, BTC for books", () => {
    expect(parseBases(args(""), "prices")).toEqual(["BTC", "ETH", "SOL"]);
    expect(parseBases(args(""), "book")).toEqual(["BTC"]);
  });

  test("parses comma and space separated symbols", () => {
    expect(parseBases(args("eth, solusdt", ["eth", "solusdt"]), "prices")).toEqual(["ETH", "SOL"]);
    expect(parseBases(args("ETH,SOL"), "book")).toEqual(["ETH"]);
  });

  test("exchange lists", () => {
    expect(parseExchangeList("all")).toBeUndefined();
    expect(parseExchangeList("binance, OKX,gate")).toEqual(["binance", "okx", "gateio"]);
    expect(parseExchangeList("nonsense")).toBeUndefined();
    expect(parseView("book")).toBe("book");
    expect(parseView(undefined)).toBe("prices");
  });

  test("definitions are rows reports with an optional symbol list", () => {
    for (const def of [pricesHeadless, bookHeadless, fundingHeadless]) {
      expect(def.shape).toBe("rows");
      expect(def.argument.kind).toBe("free-text");
      expect(def.argument.optional).toBe(true);
    }
    expect(bookHeadless.options.map((o) => o.key)).toEqual(["exchanges", "depth"]);
  });
});

describe("plugin definition", () => {
  test("declares three panes, each with a headless report, plus provider and read-only broker", () => {
    expect(sieblyCryptoPlugin.id).toBe("siebly-crypto");
    expect(sieblyCryptoPlugin.panes).toHaveLength(3);
    for (const pane of sieblyCryptoPlugin.panes ?? []) expect(pane.headless).toBeDefined();
    expect(sieblyCryptoPlugin.paneTemplates?.map((t) => t.shortcut?.prefix)).toEqual(["CXPX", "CXBK", "CXFR"]);
    expect(sieblyCryptoPlugin.capabilities).toHaveLength(1);
    expect(sieblyCryptoPlugin.broker?.id).toBe("siebly-crypto");
    expect(sieblyCryptoPlugin.hosts).toContain("api.hyperliquid.xyz");
  });
});

describe("asset data provider", () => {
  test("claims crypto perpetuals and leaves stocks alone", () => {
    expect(resolveRequest("BTC")).toEqual({ base: "BTC", exchange: "binance" });
    expect(resolveRequest("BTC", "BYBIT")).toEqual({ base: "BTC", exchange: "bybit" });
    expect(resolveRequest("ETHUSDT")).toEqual({ base: "ETH", exchange: "binance" });
    expect(resolveRequest("SOL:HYPERLIQUID")).toEqual({ base: "SOL", exchange: "hyperliquid" });
    expect(resolveRequest("AAPL")).toBeNull();
    expect(resolveRequest("BTC", "NASDAQ")).toBeNull();
  });

  test("maps a ticker to a Gloom quote with 24h change", () => {
    const q = tickerToQuote({ exchange: "okx", symbol: "BTC", contract: "BTC-USDT-SWAP", last: 90, open24h: 100, change24hPct: -10, fundingIntervalHours: 8, time: 123 }, "BTC");
    expect(q).toMatchObject({ symbol: "BTC", price: 90, change: -10, changePercent: -10, currency: "USDT", exchangeName: "OKX", changeBasis: "24h", providerId: "siebly-crypto" });
  });
});
