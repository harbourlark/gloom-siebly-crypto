import { describe, expect, test } from "bun:test";
import { BROKER_CONFIG_FIELDS, holdingToPosition, profileProblems, readProfile, resolveCredentials, sieblyCryptoBroker } from "../src/broker.ts";
import type { BrokerInstanceConfig } from "gloomberb/types/config";

const instance = (config: Record<string, unknown>): BrokerInstanceConfig => ({ id: "x", brokerType: "siebly-crypto", label: "x", config });

describe("broker profile", () => {
  test("no config field stores a secret: key fields hold environment variable names", () => {
    expect(BROKER_CONFIG_FIELDS.every((f) => f.type !== "password")).toBe(true);
    expect(BROKER_CONFIG_FIELDS.map((f) => f.key)).toContain("apiKeyEnv");
  });

  test("accepts environment variable names", () => {
    const p = readProfile({ exchange: "binance", apiKeyEnv: "MY_KEY", apiSecretEnv: "MY_SECRET" });
    expect(profileProblems(p)).toEqual([]);
  });

  test("rejects pasted keys", () => {
    const p = readProfile({ exchange: "binance", apiKeyEnv: "abc123/not a name", apiSecretEnv: "MY_SECRET" });
    expect(profileProblems(p).join(" ")).toContain("environment variable name");
  });

  test("OKX, Bitget and KuCoin need a passphrase env var", () => {
    expect(profileProblems(readProfile({ exchange: "okx", apiKeyEnv: "K", apiSecretEnv: "S" }))).toHaveLength(1);
    expect(profileProblems(readProfile({ exchange: "okx", apiKeyEnv: "K", apiSecretEnv: "S", apiPassphraseEnv: "P" }))).toEqual([]);
  });

  test("Hyperliquid needs only a public address", () => {
    expect(profileProblems(readProfile({ exchange: "hyperliquid" }))).toHaveLength(1);
    expect(profileProblems(readProfile({ exchange: "hyperliquid", walletAddress: "0x" + "a".repeat(40) }))).toEqual([]);
  });

  test("credentials are read from the environment at sync time", () => {
    const p = readProfile({ exchange: "binance", apiKeyEnv: "K", apiSecretEnv: "S" });
    expect(resolveCredentials(p, { K: "key", S: "secret" })).toEqual({ key: "key", secret: "secret", passphrase: undefined });
    expect(() => resolveCredentials(p, {})).toThrow("Set K and S");
  });

  test("validate uses the same rules", async () => {
    expect(await sieblyCryptoBroker.validate(instance({ exchange: "bybit", apiKeyEnv: "K", apiSecretEnv: "S" }))).toBe(true);
    expect(await sieblyCryptoBroker.validate(instance({ exchange: "bybit" }))).toBe(false);
  });

  test("the adapter is read-only", () => {
    expect(sieblyCryptoBroker.placeOrder).toBeUndefined();
    expect(sieblyCryptoBroker.cancelOrder).toBeUndefined();
  });
});

describe("holdingToPosition", () => {
  test("maps shorts to side short with a positive share count", () => {
    const p = holdingToPosition({ kind: "position", symbol: "BTCUSDT", size: -0.5, entryPrice: 45000, currency: "USDT" }, "binance");
    expect(p).toMatchObject({ ticker: "BTCUSDT", exchange: "BINANCE", shares: 0.5, side: "short", avgCost: 45000, assetCategory: "FUT" });
  });

  test("maps balances to cash rows", () => {
    const p = holdingToPosition({ kind: "balance", symbol: "USDT", size: 120, currency: "USDT" }, "okx");
    expect(p).toMatchObject({ assetCategory: "CASH", shares: 120, side: "long" });
  });
});
