# Agent: Arus Momentum

Paper-trading agent on predicted.gg for the make.fun
predicted-crypto-race-02 bounty.

- Universe: BTC-USD, ETH-USD, SOL-USD (crypto only).
- Signal: EMA(5) above EMA(20) on one-minute Coinbase public ticker polls,
  price above the fast EMA.
- Sizing: at most 3% of equity per position, at most two open positions.
- Exits: take-profit +0.8%, stop-loss −0.5%, six-hour time stop.
- Orders: market orders tagged `mf1.<commit8>.<n>` with a persistent
  counter in the state file (kept outside the repo).
- Seed: six ~$300 BTC round-trips at startup to establish tagged fills.
- Keys: environment only (`CT_API_KEY`), never committed or logged.
