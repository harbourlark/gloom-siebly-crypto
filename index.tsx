import { assetDataProvider } from "gloomberb/capabilities";
import type { GloomPlugin } from "gloomberb/types/plugin";
import { CryptoFundingPane, CryptoOrderBookPane, CryptoPricesPane } from "./panes.tsx";
import { sieblyCryptoBroker } from "./src/broker.ts";
import { bookHeadless, fundingHeadless, pricesHeadless } from "./src/headless.ts";
import { createSieblyCryptoProvider } from "./src/provider.ts";
import { ALL_HOSTS } from "./src/types.ts";

export const PLUGIN_ID = "siebly-crypto";

/**
 * Keyless crypto market data for Gloomberb from 10 exchanges, through the
 * Siebly TypeScript SDKs. Market data uses public endpoints only. The optional
 * broker adapter is read-only and reads API keys from environment variables
 * named in the profile, so no key is saved in Gloom config.
 */
export const sieblyCryptoPlugin: GloomPlugin = {
  id: PLUGIN_ID,
  name: "Siebly Crypto",
  version: "0.1.0",
  description: "Live crypto perpetual prices, order books and funding rates across Binance, Bybit, OKX, Bitget, Gate.io, KuCoin, Coinbase, Kraken, HTX and Hyperliquid, using the Siebly TypeScript SDKs.",
  homepage: "https://github.com/harbourlark/gloom-siebly-crypto",
  toggleable: true,
  targets: ["cli", "tui"],
  hosts: [...ALL_HOSTS],

  capabilities: [assetDataProvider(createSieblyCryptoProvider())],
  broker: sieblyCryptoBroker,

  panes: [
    {
      id: "siebly-crypto-prices",
      name: "Siebly Crypto Prices",
      icon: "C",
      component: CryptoPricesPane,
      defaultPosition: "right",
      defaultMode: "floating",
      defaultFloatingSize: { width: 100, height: 36 },
      headless: pricesHeadless,
    },
    {
      id: "siebly-crypto-book",
      name: "Siebly Crypto Order Books",
      icon: "B",
      component: CryptoOrderBookPane,
      defaultPosition: "right",
      defaultMode: "floating",
      defaultFloatingSize: { width: 110, height: 40 },
      headless: bookHeadless,
    },
    {
      id: "siebly-crypto-funding",
      name: "Siebly Crypto Funding",
      icon: "F",
      component: CryptoFundingPane,
      defaultPosition: "right",
      defaultMode: "floating",
      defaultFloatingSize: { width: 90, height: 36 },
      headless: fundingHeadless,
    },
  ],

  paneTemplates: [
    {
      id: "siebly-crypto-prices-pane",
      paneId: "siebly-crypto-prices",
      label: "Siebly Crypto Prices",
      description: "Live perpetual futures prices for BTC, ETH and SOL across 10 crypto exchanges.",
      keywords: ["crypto", "prices", "binance", "bybit", "okx", "hyperliquid", "perpetual", "siebly"],
      shortcut: { prefix: "CXPX" },
      headless: pricesHeadless,
      createInstance: () => ({ placement: "floating" }),
    },
    {
      id: "siebly-crypto-book-pane",
      paneId: "siebly-crypto-book",
      label: "Siebly Crypto Order Books",
      description: "BTC perpetual order books across 10 crypto exchanges, with spread and depth imbalance.",
      keywords: ["crypto", "order book", "depth", "spread", "liquidity", "siebly"],
      shortcut: { prefix: "CXBK" },
      headless: bookHeadless,
      createInstance: () => ({ placement: "floating" }),
    },
    {
      id: "siebly-crypto-funding-pane",
      paneId: "siebly-crypto-funding",
      label: "Siebly Crypto Funding",
      description: "Current perpetual funding rates across 10 crypto exchanges, annualised per settlement interval.",
      keywords: ["crypto", "funding", "funding rate", "perpetual", "basis", "siebly"],
      shortcut: { prefix: "CXFR" },
      headless: fundingHeadless,
      createInstance: () => ({ placement: "floating" }),
    },
  ],
};

export default sieblyCryptoPlugin;
