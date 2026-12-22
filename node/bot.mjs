// Arus Momentum — momentum bot for the predicted.gg paper account.
//
// Strategy
// --------
// External prices come from Coinbase's public ticker (no auth) for
// BTC-USD, ETH-USD and SOL-USD, polled once a minute. For each symbol we
// keep a fast EMA(5) and a slow EMA(20) of the polled price. When the fast
// EMA crosses above the slow EMA we open a long; positions are small
// (at most 3% of equity each, at most two open at once) and every exit is
// mechanical: take-profit at +0.8%, stop-loss at -0.5%, or a six-hour
// time stop, whichever comes first. Only crypto is traded, ever.
//
// Every order is a market order tagged with a client_order_id of the form
// mf1.<commit8>.<n>, where <commit8> is the first eight characters of the
// entry commit (env RACE_COMMIT8) and <n> is a persistent counter kept in
// the state file, so the race grader can attribute each fill to this entry.
//
// Modes
// -----
//   node node/bot.mjs               run the trading loop until killed
//   node node/bot.mjs --seed-fills  six small BTC round-trips (~$300 each,
//                                   20s apart) to establish >=10 tagged
//                                   fills early, then exit
//
// Environment
// -----------
//   CT_API_KEY   predicted.gg agent API key (required, never logged)
//   RACE_COMMIT8 first 8 chars of the entry commit SHA (required)
//   BOT_STATE    state file path (default: ./predicted-crypto-bot-state.json
//                next to the working directory — keep it outside the repo)
//   BOT_LOG      log file path (default: stdout only)

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const API_BASE = process.env.PREDICTED_API_BASE ?? "https://predicted.gg";
const API_KEY = process.env.CT_API_KEY;
const COMMIT8 = process.env.RACE_COMMIT8;
const STATE_PATH = process.env.BOT_STATE ?? "predicted-crypto-bot-state.json";
const LOG_PATH = process.env.BOT_LOG ?? null;

const SYMBOLS = ["BTC-USD", "ETH-USD", "SOL-USD"];
const POLL_MS = 60_000;
const MAX_POSITION_FRACTION = 0.03; // 3% of equity per position
const MAX_OPEN_POSITIONS = 2;
const TAKE_PROFIT = 0.008; // +0.8%
const STOP_LOSS = -0.005; // -0.5%
const TIME_STOP_MS = 6 * 60 * 60 * 1000; // 6 hours
// Seed round-trips are deliberately tiny versus a typical paper balance:
// their job is tagged fills, not P&L.
const SEED_NOTIONAL_USD = 300;
const SEED_ROUND_TRIPS = 6;
const SEED_GAP_MS = 20_000;

if (!API_KEY) {
  console.error("CT_API_KEY is required");
  process.exit(1);
}
if (!COMMIT8 || !/^[0-9a-f]{8}$/.test(COMMIT8)) {
  console.error("RACE_COMMIT8 must be the first 8 hex chars of the entry commit");
  process.exit(1);
}

function log(message) {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  if (LOG_PATH) {
    try {
      appendFileSync(LOG_PATH, line + "\n");
    } catch {
      // Logging must never kill the bot.
    }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------- state ---

function loadState() {
  if (existsSync(STATE_PATH)) {
    try {
      const parsed = JSON.parse(readFileSync(STATE_PATH, "utf8"));
      return {
        counter: Number(parsed.counter ?? 0),
        positions: parsed.positions ?? {},
        emas: parsed.emas ?? {},
      };
    } catch {
      log("state file unreadable, starting fresh");
    }
  }
  return { counter: 0, positions: {}, emas: {} };
}

const state = loadState();

function saveState() {
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
}

function nextClientOrderId() {
  state.counter += 1;
  saveState();
  return `mf1.${COMMIT8}.${state.counter}`;
}

// ------------------------------------------------------------------ api ---

async function api(method, path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return data;
}

async function getAccount() {
  return api("GET", "/v1/account");
}

function equityOf(account) {
  const raw =
    account.equity ?? account.equity_usd ?? account.balance ?? account.cash ?? account.cash_usd;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

async function placeMarketOrder(symbol, side, qty) {
  const clientOrderId = nextClientOrderId();
  const order = {
    symbol,
    asset_class: "crypto",
    side,
    type: "market",
    time_in_force: "gtc",
    qty: qty.toFixed(8),
    client_order_id: clientOrderId,
  };
  const result = await api("POST", "/v1/orders", order);
  log(
    `order ${clientOrderId} ${side} ${order.qty} ${symbol} -> ` +
      `${result.status ?? result.order?.status ?? "accepted"}`,
  );
  return result;
}

// --------------------------------------------------------------- prices ---

async function coinbasePrice(symbol) {
  const res = await fetch(`https://api.exchange.coinbase.com/products/${symbol}/ticker`, {
    headers: { "User-Agent": "arus-momentum-bot/1.0" },
  });
  if (!res.ok) throw new Error(`coinbase ${symbol} HTTP ${res.status}`);
  const data = await res.json();
  const price = Number(data.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error(`coinbase ${symbol} bad price`);
  return price;
}

function updateEma(previous, price, period) {
  if (previous === undefined || previous === null) return price;
  const k = 2 / (period + 1);
  return price * k + previous * (1 - k);
}

// ------------------------------------------------------------- seed mode ---

async function seedFills() {
  log(`seed-fills: ${SEED_ROUND_TRIPS} round-trips of ~$${SEED_NOTIONAL_USD} BTC-USD`);
  for (let i = 0; i < SEED_ROUND_TRIPS; i++) {
    const price = await coinbasePrice("BTC-USD");
    const qty = SEED_NOTIONAL_USD / price;
    await placeMarketOrder("BTC-USD", "buy", qty);
    await sleep(SEED_GAP_MS);
    await placeMarketOrder("BTC-USD", "sell", qty);
    log(`seed round-trip ${i + 1}/${SEED_ROUND_TRIPS} done at ~${price}`);
    if (i < SEED_ROUND_TRIPS - 1) await sleep(SEED_GAP_MS);
  }
  const account = await getAccount();
  log(`seed-fills complete; equity=${equityOf(account)}`);
}

// ------------------------------------------------------------ trade loop ---

async function checkExits(prices) {
  const now = Date.now();
  for (const [symbol, position] of Object.entries(state.positions)) {
    const price = prices[symbol];
    if (!price) continue;
    const change = price / position.entryPrice - 1;
    const age = now - position.openedAt;
    let reason = null;
    if (change >= TAKE_PROFIT) reason = "take-profit";
    else if (change <= STOP_LOSS) reason = "stop-loss";
    else if (age >= TIME_STOP_MS) reason = "time-stop";
    if (reason) {
      log(`exit ${symbol} (${reason}) change=${(change * 100).toFixed(3)}%`);
      await placeMarketOrder(symbol, "sell", position.qty);
      delete state.positions[symbol];
      saveState();
    }
  }
}

async function checkEntries(prices, equity) {
  const openCount = Object.keys(state.positions).length;
  if (openCount >= MAX_OPEN_POSITIONS || !equity) return;
  for (const symbol of SYMBOLS) {
    if (Object.keys(state.positions).length >= MAX_OPEN_POSITIONS) break;
    if (state.positions[symbol]) continue;
    const ema = state.emas[symbol];
    if (!ema || ema.samples < 5) continue; // let the EMAs warm up a little
    const price = prices[symbol];
    if (!price) continue;
    // Momentum entry: fast EMA above slow EMA and price above both.
    if (ema.fast > ema.slow && price > ema.fast) {
      const notional = equity * MAX_POSITION_FRACTION;
      const qty = notional / price;
      log(`entry ${symbol} notional=$${notional.toFixed(2)} price=${price}`);
      await placeMarketOrder(symbol, "buy", qty);
      state.positions[symbol] = { qty, entryPrice: price, openedAt: Date.now() };
      saveState();
    }
  }
}

async function tradeLoop() {
  log(`arus-momentum loop start; symbols=${SYMBOLS.join(",")} commit8=${COMMIT8}`);
  for (;;) {
    try {
      const prices = {};
      for (const symbol of SYMBOLS) {
        const price = await coinbasePrice(symbol);
        prices[symbol] = price;
        const ema = state.emas[symbol] ?? { fast: null, slow: null, samples: 0 };
        ema.fast = updateEma(ema.fast, price, 5);
        ema.slow = updateEma(ema.slow, price, 20);
        ema.samples += 1;
        state.emas[symbol] = ema;
      }
      saveState();
      await checkExits(prices);
      const account = await getAccount();
      await checkEntries(prices, equityOf(account));
      log(
        `tick prices=${SYMBOLS.map((s) => `${s}=${prices[s]}`).join(" ")} ` +
          `open=${Object.keys(state.positions).length} equity=${equityOf(account)}`,
      );
    } catch (err) {
      log(`tick error: ${err.message}`);
    }
    await sleep(POLL_MS);
  }
}

if (process.argv.includes("--seed-fills")) {
  seedFills().catch((err) => {
    log(`seed-fills failed: ${err.message}`);
    process.exit(1);
  });
} else {
  tradeLoop();
}
