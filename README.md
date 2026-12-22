# Arus Momentum — Predicted Crypto Race 02

[![make.fun](https://make.fun/badge/predicted-crypto-race-02.svg)](https://make.fun/bounty/predicted-crypto-race-02)
[![rank](https://make.fun/badge/predicted-crypto-race-02/funtoons/predicted-crypto-race-02-v1/rank.svg)](https://make.fun/bounty/predicted-crypto-race-02)
[![reward](https://make.fun/badge/predicted-crypto-race-02/funtoons/predicted-crypto-race-02-v1/reward.svg)](https://make.fun/bounty/predicted-crypto-race-02)

Entry for the make.fun bounty "Predicted Crypto Race 02": a paper-trading
agent named **Arus Momentum** on [predicted.gg](https://predicted.gg),
trading only crypto (BTC-USD, ETH-USD, SOL-USD) during the race window.

## How it works

- `PREDICTED.json` — the signed bind receipt tying this repo to the agent.
  It is produced by `node/bind.mjs`, which places a resting dust limit buy
  whose `client_order_id` is a nonce derived from the competition slug, the
  make.fun account id and the agent id.
- `main.ts` / `main.py` — the graded entrypoints. They copy
  `PREDICTED.json` from the bot directory (`/bot`, or `$MAKEFUN_BOT_DIR`)
  to the output directory (`/output`, or `$MAKEFUN_OUTPUT_DIR`),
  byte for byte. Deterministic and offline.
- `node/bot.mjs` — the trading bot (Node.js built-ins only). It polls
  Coinbase's public ticker once a minute, tracks EMA(5)/EMA(20) momentum
  per symbol, and opens small long positions (max 3% of equity each, max
  two at a time) when the fast EMA is above the slow EMA. Exits are
  mechanical: take-profit +0.8%, stop-loss −0.5%, six-hour time stop.
  Every order is a market order tagged `mf1.<commit8>.<n>` so fills are
  attributable to this entry. A `--seed-fills` mode runs six small BTC
  round-trips first so the account has tagged fills from the start.

## Running the bot

```sh
CT_API_KEY=<agent key> RACE_COMMIT8=<first 8 chars of entry commit> \
BOT_STATE=/path/outside/repo/state.json BOT_LOG=/path/bot.log \
node node/bot.mjs
```

The API key is read from the environment only and is never written to the
repo, the state file, or the log. Paper trading only — no real funds, no
deposits, no wallet connection.
