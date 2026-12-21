import type { BrokerAdapter, BrokerConfigField, BrokerPosition } from "gloomberb/types/broker";
import type { BrokerInstanceConfig } from "gloomberb/types/config";
import { USDMClient as BinanceUsdmClient } from "binance";
import { RestClientV5 as BybitRest } from "bybit-api";
import { RestClient as OkxRest } from "okx-api";
import { RestClientV2 as BitgetRest } from "bitget-api";
import { RestClient as GateRest } from "gateio-api";
import { FuturesClient as KucoinFutures } from "kucoin-api";
import { CBAdvancedTradeClient as CoinbaseAdvanced } from "coinbase-api";
import { DerivativesClient as KrakenDerivatives } from "@siebly/kraken-api";
import { FuturesClient as HtxFutures } from "@siebly/htx-api";
import { RestClient as HyperliquidRest } from "@siebly/hyperliquid-api";
import { EXCHANGES, EXCHANGE_IDS, type AccountHolding, type ExchangeId } from "./types.ts";
import { parseExchange } from "./symbols.ts";
import { toNum } from "./util.ts";

export const BROKER_ID = "siebly-crypto";

/**
 * The profile stores the *names* of environment variables, never the keys
 * themselves, so saved Gloom config never holds a secret in plaintext.
 */
export const BROKER_CONFIG_FIELDS: BrokerConfigField[] = [
  {
    key: "exchange",
    label: "Exchange",
    type: "select",
    required: true,
    defaultValue: "binance",
    options: EXCHANGE_IDS.map((id) => ({ label: EXCHANGES[id].name, value: id })),
  },
  {
    key: "apiKeyEnv",
    label: "API key env var",
    type: "text",
    required: false,
    placeholder: "e.g. SIEBLY_BINANCE_KEY (the variable name, not the key)",
  },
  {
    key: "apiSecretEnv",
    label: "API secret env var",
    type: "text",
    required: false,
    placeholder: "e.g. SIEBLY_BINANCE_SECRET (the variable name, not the secret)",
  },
  {
    key: "apiPassphraseEnv",
    label: "Passphrase env var",
    type: "text",
    required: false,
    placeholder: "OKX, Bitget and KuCoin only",
  },
  {
    key: "walletAddress",
    label: "Wallet address",
    type: "text",
    required: false,
    placeholder: "Hyperliquid only: 0x public address (no key needed)",
  },
  {
    key: "environment",
    label: "Environment",
    type: "select",
    required: false,
    defaultValue: "mainnet",
    options: [
      { label: "Mainnet (read-only)", value: "mainnet" },
      { label: "Testnet (read-only)", value: "testnet" },
    ],
  },
];

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PASSPHRASE_EXCHANGES: readonly ExchangeId[] = ["okx", "bitget", "kucoin"];

export interface BrokerProfile {
  exchange: ExchangeId;
  apiKeyEnv?: string;
  apiSecretEnv?: string;
  apiPassphraseEnv?: string;
  walletAddress?: string;
  testnet: boolean;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function readProfile(config: Record<string, unknown>): BrokerProfile {
  const exchange = parseExchange(str(config.exchange) ?? "binance") ?? "binance";
  return {
    exchange,
    apiKeyEnv: str(config.apiKeyEnv),
    apiSecretEnv: str(config.apiSecretEnv),
    apiPassphraseEnv: str(config.apiPassphraseEnv),
    walletAddress: str(config.walletAddress),
    testnet: str(config.environment) === "testnet",
  };
}

/** Returns a list of problems. Empty means the profile is well formed. */
export function profileProblems(profile: BrokerProfile): string[] {
  const problems: string[] = [];
  if (profile.exchange === "hyperliquid") {
    if (!profile.walletAddress || !/^0x[0-9a-fA-F]{40}$/.test(profile.walletAddress)) {
      problems.push("Hyperliquid needs a 0x wallet address (public, no key).");
    }
    return problems;
  }
  for (const [label, name] of [["API key", profile.apiKeyEnv], ["API secret", profile.apiSecretEnv]] as const) {
    if (!name) problems.push(label + " env var is not set.");
    else if (!ENV_NAME.test(name)) problems.push(label + " field must hold an environment variable name, not a key.");
  }
  if (PASSPHRASE_EXCHANGES.includes(profile.exchange)) {
    if (!profile.apiPassphraseEnv) problems.push(EXCHANGES[profile.exchange].name + " needs a passphrase env var.");
    else if (!ENV_NAME.test(profile.apiPassphraseEnv)) problems.push("Passphrase field must hold an environment variable name, not the passphrase.");
  } else if (profile.apiPassphraseEnv && !ENV_NAME.test(profile.apiPassphraseEnv)) {
    problems.push("Passphrase field must hold an environment variable name, not the passphrase.");
  }
  return problems;
}

interface Credentials {
  key: string;
  secret: string;
  passphrase?: string;
}

export function resolveCredentials(profile: BrokerProfile, env: Record<string, string | undefined> = process.env): Credentials {
  const key = profile.apiKeyEnv ? env[profile.apiKeyEnv] : undefined;
  const secret = profile.apiSecretEnv ? env[profile.apiSecretEnv] : undefined;
  const passphrase = profile.apiPassphraseEnv ? env[profile.apiPassphraseEnv] : undefined;
  if (!key || !secret) {
    throw new Error("Set " + (profile.apiKeyEnv ?? "the API key env var") + " and " + (profile.apiSecretEnv ?? "the API secret env var") + " in the environment before syncing.");
  }
  if (PASSPHRASE_EXCHANGES.includes(profile.exchange) && !passphrase) {
    throw new Error("Set " + (profile.apiPassphraseEnv ?? "the passphrase env var") + " in the environment before syncing.");
  }
  return { key, secret, passphrase };
}

function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(rec) : [];
}

function balance(symbol: string, size: number | undefined, currency: string, extra: Partial<AccountHolding> = {}): AccountHolding | null {
  if (size === undefined || size === 0) return null;
  return { kind: "balance", symbol, size, currency, ...extra };
}

function position(symbol: string, size: number | undefined, currency: string, extra: Partial<AccountHolding> = {}): AccountHolding | null {
  if (size === undefined || size === 0) return null;
  return { kind: "position", symbol, size, currency, ...extra };
}

function compact(items: (AccountHolding | null)[]): AccountHolding[] {
  return items.filter((h): h is AccountHolding => h !== null);
}

type HexAddress = Parameters<HyperliquidRest["getPerpAccountSummary"]>[0] extends { user?: infer U } | undefined ? NonNullable<U> : string;

export async function fetchHoldings(profile: BrokerProfile, env: Record<string, string | undefined> = process.env): Promise<AccountHolding[]> {
  if (profile.exchange === "hyperliquid") {
    const client = new HyperliquidRest({ testnet: profile.testnet });
    const summary = await client.getPerpAccountSummary({ user: profile.walletAddress as HexAddress });
    const accountValue = toNum(summary.marginSummary?.accountValue);
    return compact([
      balance("USDC", accountValue, "USDC", { marketValue: accountValue }),
      ...summary.assetPositions.map((entry) => {
        const p = entry.position;
        return position(p.coin, toNum(p.szi), "USDC", {
          entryPrice: toNum(p.entryPx),
          marketValue: toNum(p.positionValue),
          unrealisedPnl: toNum(p.unrealizedPnl),
        });
      }),
    ]);
  }

  const creds = resolveCredentials(profile, env);
  switch (profile.exchange) {
    case "binance": {
      const client = new BinanceUsdmClient({ api_key: creds.key, api_secret: creds.secret, testnet: profile.testnet });
      const [balances, positions] = await Promise.all([client.getBalanceV3(), client.getPositions()]);
      return compact([
        ...balances.map((b) => balance(b.asset, toNum(b.balance), b.asset)),
        ...positions.map((p) => position(p.symbol, toNum(p.positionAmt), "USDT", {
          entryPrice: toNum(p.entryPrice),
          markPrice: toNum(p.markPrice),
          marketValue: toNum(p.notional),
          unrealisedPnl: toNum(p.unRealizedProfit),
        })),
      ]);
    }
    case "bybit": {
      const client = new BybitRest({ key: creds.key, secret: creds.secret, testnet: profile.testnet });
      const [wallet, positions] = await Promise.all([
        client.getWalletBalance({ accountType: "UNIFIED" }),
        client.getPositionInfo({ category: "linear", settleCoin: "USDT" }),
      ]);
      const coins = list(wallet.result.list[0]?.coin);
      return compact([
        ...coins.map((c) => balance(String(c.coin ?? ""), toNum(c.walletBalance), String(c.coin ?? ""), { marketValue: toNum(c.usdValue) })),
        ...list(positions.result.list).map((p) => {
          const size = toNum(p.size);
          const signed = size === undefined ? undefined : p.side === "Sell" ? -size : size;
          return position(String(p.symbol ?? ""), signed, "USDT", {
            entryPrice: toNum(p.avgPrice),
            markPrice: toNum(p.markPrice),
            marketValue: toNum(p.positionValue),
            unrealisedPnl: toNum(p.unrealisedPnl),
          });
        }),
      ]);
    }
    case "okx": {
      const client = new OkxRest({ apiKey: creds.key, apiSecret: creds.secret, apiPass: creds.passphrase });
      const [balances, positions] = await Promise.all([client.getBalance(), client.getPositions()]);
      const details = list(balances[0]?.details);
      return compact([
        ...details.map((d) => balance(String(d.ccy ?? ""), toNum(d.cashBal ?? d.eq), String(d.ccy ?? ""), { marketValue: toNum(d.eqUsd) })),
        ...positions.map((p) => {
          const r = rec(p);
          const size = toNum(r.pos);
          const signed = size === undefined ? undefined : r.posSide === "short" ? -Math.abs(size) : size;
          return position(String(r.instId ?? ""), signed, "USDT", {
            entryPrice: toNum(r.avgPx),
            markPrice: toNum(r.markPx),
            marketValue: toNum(r.notionalUsd),
            unrealisedPnl: toNum(r.upl),
          });
        }),
      ]);
    }
    case "bitget": {
      const client = new BitgetRest({ apiKey: creds.key, apiSecret: creds.secret, apiPass: creds.passphrase });
      const [assets, positions] = await Promise.all([
        client.getFuturesAccountAssets({ productType: "USDT-FUTURES" }),
        client.getFuturesPositions({ productType: "USDT-FUTURES", marginCoin: "USDT" }),
      ]);
      return compact([
        ...assets.data.map((a) => balance(a.marginCoin, toNum(a.accountEquity), a.marginCoin, { marketValue: toNum(a.usdtEquity), unrealisedPnl: toNum(a.unrealizedPL) })),
        ...positions.data.map((p) => {
          const size = toNum(p.total);
          const signed = size === undefined ? undefined : p.holdSide === "short" ? -size : size;
          return position(p.symbol, signed, "USDT", { entryPrice: toNum(p.openPriceAvg), markPrice: toNum(p.markPrice), unrealisedPnl: toNum(p.unrealizedPL) });
        }),
      ]);
    }
    case "gateio": {
      const client = new GateRest({ apiKey: creds.key, apiSecret: creds.secret });
      const [account, positions] = await Promise.all([
        client.getFuturesAccount({ settle: "usdt" }),
        client.getFuturesPositions({ settle: "usdt" }),
      ]);
      const a = rec(account);
      return compact([
        balance("USDT", toNum(a.total), "USDT", { unrealisedPnl: toNum(a.unrealised_pnl) }),
        ...positions.map((p) => {
          const r = rec(p);
          return position(String(r.contract ?? ""), toNum(r.size), "USDT", { entryPrice: toNum(r.entry_price), markPrice: toNum(r.mark_price), marketValue: toNum(r.value), unrealisedPnl: toNum(r.unrealised_pnl) });
        }),
      ]);
    }
    case "kucoin": {
      const client = new KucoinFutures({ apiKey: creds.key, apiSecret: creds.secret, apiPassphrase: creds.passphrase });
      const [overview, positions] = await Promise.all([
        client.getBalance({ currency: "USDT" }),
        client.getPositions(),
      ]);
      const o = rec(overview.data);
      return compact([
        balance("USDT", toNum(o.accountEquity ?? o.marginBalance), "USDT", { unrealisedPnl: toNum(o.unrealisedPNL) }),
        ...list(positions.data).map((r) => {
          const qty = toNum(r.currentQty);
          return position(String(r.symbol ?? ""), qty, "USDT", { entryPrice: toNum(r.avgEntryPrice), markPrice: toNum(r.markPrice), marketValue: toNum(r.markValue), unrealisedPnl: toNum(r.unrealisedPnl) });
        }),
      ]);
    }
    case "coinbase": {
      const client = new CoinbaseAdvanced({ apiKey: creds.key, apiSecret: creds.secret });
      const accounts = await client.getAccounts({ limit: 250 });
      return compact(list(accounts.accounts).map((a) => {
        const available = rec(a.available_balance);
        const hold = rec(a.hold);
        const currency = String(available.currency ?? a.currency ?? "");
        const size = (toNum(available.value) ?? 0) + (toNum(hold.value) ?? 0);
        return balance(currency, size, currency);
      }));
    }
    case "kraken": {
      const client = new KrakenDerivatives({ apiKey: creds.key, apiSecret: creds.secret });
      const [accounts, positions] = await Promise.all([client.getAccounts(), client.getOpenPositions()]);
      const holdings: (AccountHolding | null)[] = [];
      const accountsRec = rec(accounts.accounts);
      const flex = rec(accountsRec.flex);
      if (Object.keys(flex).length > 0) {
        holdings.push(balance("USD", toNum(flex.portfolioValue ?? flex.collateralValue), "USD", { unrealisedPnl: toNum(flex.totalUnrealized) }));
      }
      for (const [name, value] of Object.entries(accountsRec)) {
        if (name === "flex") continue;
        const balances = rec(rec(value).balances);
        for (const [asset, amount] of Object.entries(balances)) holdings.push(balance(asset.toUpperCase(), toNum(amount), asset.toUpperCase()));
      }
      for (const p of list(positions.openPositions)) {
        const size = toNum(p.size);
        const signed = size === undefined ? undefined : p.side === "short" ? -size : size;
        holdings.push(position(String(p.symbol ?? "").toUpperCase(), signed, "USD", { entryPrice: toNum(p.price), unrealisedPnl: toNum(p.unrealizedFunding) }));
      }
      return compact(holdings);
    }
    case "htx": {
      const client = new HtxFutures({ apiKey: creds.key, apiSecret: creds.secret });
      const accounts = await client.getLinearSwapCrossAccountInfo();
      return compact(list(accounts.data).map((a) => balance(String(a.margin_asset ?? "USDT"), toNum(a.margin_balance), String(a.margin_asset ?? "USDT"), { unrealisedPnl: toNum(a.profit_unreal) })));
    }
  }
}

export function holdingToPosition(holding: AccountHolding, exchange: ExchangeId): BrokerPosition {
  const info = EXCHANGES[exchange];
  const position: BrokerPosition = {
    ticker: holding.symbol,
    exchange: info.code,
    shares: Math.abs(holding.size),
    currency: holding.currency,
    name: holding.kind === "balance" ? holding.symbol + " balance" : holding.symbol + " perpetual",
    assetCategory: holding.kind === "balance" ? "CASH" : "FUT",
    side: holding.size < 0 ? "short" : "long",
  };
  if (holding.entryPrice !== undefined) position.avgCost = holding.entryPrice;
  if (holding.markPrice !== undefined) position.markPrice = holding.markPrice;
  if (holding.marketValue !== undefined) position.marketValue = Math.abs(holding.marketValue);
  if (holding.unrealisedPnl !== undefined) position.unrealizedPnl = holding.unrealisedPnl;
  return position;
}

/** Read-only: no order methods are implemented, so Gloom cannot trade through this adapter. */
export const sieblyCryptoBroker: BrokerAdapter = {
  id: BROKER_ID,
  name: "Siebly Crypto (read-only)",
  configSchema: BROKER_CONFIG_FIELDS,

  async validate(instance: BrokerInstanceConfig) {
    return profileProblems(readProfile(instance.config)).length === 0;
  },

  async importPositions(instance: BrokerInstanceConfig) {
    const profile = readProfile(instance.config);
    const problems = profileProblems(profile);
    if (problems.length > 0) throw new Error(problems.join(" "));
    const holdings = await fetchHoldings(profile);
    return holdings.map((h) => holdingToPosition(h, profile.exchange));
  },

  toConfigValues(instance) {
    const p = readProfile(instance.config);
    return {
      exchange: p.exchange,
      apiKeyEnv: p.apiKeyEnv ?? "",
      apiSecretEnv: p.apiSecretEnv ?? "",
      apiPassphraseEnv: p.apiPassphraseEnv ?? "",
      walletAddress: p.walletAddress ?? "",
      environment: p.testnet ? "testnet" : "mainnet",
    };
  },
};
