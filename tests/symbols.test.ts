import { describe, expect, test } from "bun:test";
import { contractFor, exchangeFromCode, parseExchange, parseSymbol } from "../src/symbols.ts";
import { EXCHANGE_IDS } from "../src/types.ts";

describe("parseSymbol", () => {
  test("accepts common symbol spellings", () => {
    for (const input of ["BTC", "btc", "BTCUSDT", "BTC-USDT", "BTC/USD", "BTC-USD-PERP", "$BTC", "XBT", " BTC "]) {
      expect(parseSymbol(input).base).toBe("BTC");
    }
    expect(parseSymbol("ETHUSDC").base).toBe("ETH");
    expect(parseSymbol("SOL").base).toBe("SOL");
  });

  test("reads a venue from a :EXCHANGE suffix or the exchange argument", () => {
    expect(parseSymbol("BTC:OKX")).toEqual({ base: "BTC", exchange: "okx" });
    expect(parseSymbol("BTCUSDT", "Hyperliquid")).toEqual({ base: "BTC", exchange: "hyperliquid" });
    expect(parseSymbol("ETH:gate.io")).toEqual({ base: "ETH", exchange: "gateio" });
    expect(parseSymbol("ETH", "huobi")).toEqual({ base: "ETH", exchange: "htx" });
  });

  test("rejects junk", () => {
    expect(() => parseSymbol("")).toThrow();
    expect(() => parseSymbol("BTC!")).toThrow();
  });
});

describe("exchanges", () => {
  test("aliases map to ids", () => {
    expect(parseExchange("Gate")).toBe("gateio");
    expect(parseExchange("OKEx")).toBe("okx");
    expect(parseExchange("hl")).toBe("hyperliquid");
    expect(parseExchange("nasdaq")).toBeUndefined();
    expect(exchangeFromCode("BINANCE")).toBe("binance");
    expect(exchangeFromCode("NYSE")).toBeUndefined();
  });

  test("contract names follow each venue", () => {
    expect(contractFor("binance", "BTC")).toBe("BTCUSDT");
    expect(contractFor("okx", "BTC")).toBe("BTC-USDT-SWAP");
    expect(contractFor("gateio", "BTC")).toBe("BTC_USDT");
    expect(contractFor("kucoin", "BTC")).toBe("XBTUSDTM");
    expect(contractFor("kraken", "BTC")).toBe("PF_XBTUSD");
    expect(contractFor("htx", "ETH")).toBe("ETH-USDT");
    expect(contractFor("hyperliquid", "ETH")).toBe("ETH");
    expect(EXCHANGE_IDS).toHaveLength(10);
  });
});
