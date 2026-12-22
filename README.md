# Siebly Crypto for Gloomberb

Live crypto perpetual futures data for [Gloomberb](https://github.com/gloom-sh/gloomberb), the finance terminal that runs in your terminal. The plugin reads public market data from 10 exchanges through the [Siebly](https://siebly.io/) TypeScript SDKs. Prices, order books and funding rates need no API keys.

Checked against Gloomberb 0.21.4. Requires Gloomberb 0.20.0 or later, and Bun, which Gloomberb uses to install plugins.

## Install

```bash
gloom install harbourlark/gloom-siebly-crypto
gloom plugin doctor siebly-crypto
```

To work on a local checkout instead:

```bash
git clone https://github.com/harbourlark/gloom-siebly-crypto.git
cd gloom-siebly-crypto && bun install
gloom plugin link .
```

The Siebly SDKs sign requests with `node:crypto`, so the plugin targets the terminal and CLI (`cli`, `tui`) and not the web client.

## Exchanges and SDKs

| Exchange | npm package | Contract used | Funding interval |
|---|---|---|---|
| Binance | [`binance`](https://github.com/sieblyio/binance) | `BTCUSDT` USD-M perpetual | 8h |
| Bybit | [`bybit-api`](https://github.com/sieblyio/bybit-api) | `BTCUSDT` linear perpetual | 8h |
| OKX | [`okx-api`](https://github.com/sieblyio/okx-api) | `BTC-USDT-SWAP` | 8h |
| Bitget | [`bitget-api`](https://github.com/sieblyio/bitget-api) | `BTCUSDT` USDT futures | 8h |
| Gate.io | [`gateio-api`](https://github.com/sieblyio/gateio-api) | `BTC_USDT` | 8h |
| KuCoin | [`kucoin-api`](https://github.com/sieblyio/kucoin-api) | `XBTUSDTM` | 8h |
| Coinbase | [`coinbase-api`](https://github.com/sieblyio/coinbase-api) | US perpetual-style future, e.g. `BIP-20DEC30-CDE` | 1h |
| Kraken | [`@siebly/kraken-api`](https://github.com/sieblyio/kraken-api) | `PF_XBTUSD` | 1h |
| HTX | [`@siebly/htx-api`](https://github.com/sieblyio/htx-api) | `BTC-USDT` linear swap | 8h |
| Hyperliquid | [`@siebly/hyperliquid-api`](https://github.com/sieblyio/hyperliquid-api) | `BTC` | 1h |

SDK reference and guides: [docs.siebly.com](https://docs.siebly.com/) ([Hyperliquid](https://docs.siebly.com/hyperliquid/)) and [siebly.com](https://siebly.com/).

## Panes

| Command | Pane | Shows |
|---|---|---|
| `CXPX` | Siebly Crypto Prices | Last price, 24h change, bid, ask and funding for BTC, ETH and SOL on each exchange, with the median across venues |
| `CXBK` | Siebly Crypto Order Books | Best bid and ask, spread in basis points, depth and imbalance per exchange, then the top levels of each book |
| `CXFR` | Siebly Crypto Funding | Current funding rate, settlement interval and annualised rate per exchange |

Panes refresh every 15 seconds. An exchange that fails is listed under the table and the others still show.

## Headless reports with `gloom fn`

Each pane also answers `gloom fn`, so the same data is available as text, JSON, CSV or NDJSON for scripts and for Ask Gloom.

```bash
gloom fn CXPX                          # BTC, ETH and SOL prices on all 10 exchanges
gloom fn CXPX BTC,ETH --exchanges binance,okx,hyperliquid
gloom fn CXBK BTC --depth 5            # order books for one symbol
gloom fn CXBK ETH --exchanges bybit,kraken --json
gloom fn CXFR BTC,SOL                  # funding rates, annualised per interval
```

Symbols can be written as `BTC`, `BTCUSDT`, `BTC-USDT` or `BTC-USD-PERP`. `--exchanges` takes a comma-separated list (`binance, bybit, okx, bitget, gateio, kucoin, coinbase, kraken, htx, hyperliquid`) or `all`.

Annualised funding scales each venue's settlement interval to a year so venues with 1h and 8h intervals can be compared. It is not a forecast.

## Quote provider

The plugin registers an `assetDataProvider` called `siebly-crypto`. It answers quotes for crypto perpetuals and leaves shares and other listings to Gloom's other sources.

```bash
gloom quote BTC:OKX --json
gloom quote ETH:HYPERLIQUID --json
gloom api invoke asset-data.siebly-crypto.getQuote '{"ticker":"SOL","exchange":"KRAKEN"}' --json
```

Without an exchange, a bare `BTC` or a pair such as `BTCUSDT` is quoted from Binance USD-M perpetuals. Price history returns hourly perpetual candles for every exchange except Kraken, which the provider reports as a miss.

## Read-only broker profile

Add a "Siebly Crypto (read-only)" profile in the Brokers pane to import balances and perpetual positions. The adapter has no order methods.

The profile never stores an API key. Its fields hold the **names** of environment variables, and the plugin reads the values from the environment when it syncs:

| Field | Example value |
|---|---|
| Exchange | `binance` |
| API key env var | `SIEBLY_BINANCE_KEY` |
| API secret env var | `SIEBLY_BINANCE_SECRET` |
| Passphrase env var | `SIEBLY_OKX_PASSPHRASE` (OKX, Bitget, KuCoin) |
| Wallet address | Hyperliquid only, a public `0x` address, no key |
| Environment | `mainnet` or `testnet` (Binance, Bybit, Hyperliquid) |

Validation rejects a value that is not a valid environment variable name, so a pasted key fails before anything is saved. Use read-only API keys where the exchange offers them.

Coverage: balances and perpetual positions for Binance, Bybit, OKX, Bitget, Gate.io, KuCoin and Kraken; balances for Coinbase and HTX; account value and perpetual positions for Hyperliquid.

## Development

```bash
bun install
bun run typecheck
bun test
```

Typechecking needs the Gloomberb host linked as `node_modules/gloomberb`, the same way Gloomberb links it when it installs a plugin. The CI workflow does this against a pinned Gloomberb commit.

```
gloom.json        plugin manifest read by Gloomberb and plugins.gloom.sh
index.tsx         plugin entry: provider, broker, panes, headless reports
panes.tsx         the three terminal panes
src/exchanges.ts  one adapter per exchange, built on the Siebly SDKs
src/market.ts     fan-out across exchanges, book and price comparison
src/provider.ts   assetDataProvider
src/broker.ts     read-only BrokerAdapter
src/headless.ts   gloom fn reports
tests/            unit tests, no network
```

## Links

- Siebly: [siebly.io](https://siebly.io/) and [siebly.com](https://siebly.com/)
- SDK documentation: [docs.siebly.com](https://docs.siebly.com/)
- Gloomberb plugin guide: [PLUGINS.md](https://github.com/gloom-sh/gloomberb/blob/main/PLUGINS.md)

## Licence

MIT
