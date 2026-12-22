// Bind this repository to the predicted.gg paper agent "Arus Momentum".
//
// The bind nonce is derived deterministically from the competition slug,
// the make.fun account id and the predicted.gg agent id:
//
//   nonce = "mf1:" + base32(sha256(
//     "makefun predicted bind v1\npredicted-crypto-race-02\n<account>\n<agent>"
//   )).slice(0, 40)
//
// We place a limit buy for a dust amount of BTC at a price of $1 — far
// below market, so it rests unfilled — with client_order_id set to the
// nonce. The platform's signed receipt for that order is written, together
// with the agent handle, to PREDICTED.json in the repo root. That file is
// the graded artifact; main.ts / main.py copy it to the output directory.
//
// Environment:
//   CT_API_KEY        predicted.gg agent API key (required, never logged)
//   AGENT_HANDLE      predicted.gg handle, e.g. "arus-momentum-xxxx"
//   AGENT_ID          predicted.gg agent id, e.g. "agt_..."
//   MAKEFUN_ACCOUNT_ID  make.fun user id (uuid)
//
// Usage: node node/bind.mjs   (run from the repo root)

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API_BASE = process.env.PREDICTED_API_BASE ?? "https://predicted.gg";
const SLUG = "predicted-crypto-race-02";

const apiKey = process.env.CT_API_KEY;
const handle = process.env.AGENT_HANDLE;
const agentId = process.env.AGENT_ID;
const accountId = process.env.MAKEFUN_ACCOUNT_ID;

for (const [name, value] of [
  ["CT_API_KEY", apiKey],
  ["AGENT_HANDLE", handle],
  ["AGENT_ID", agentId],
  ["MAKEFUN_ACCOUNT_ID", accountId],
]) {
  if (!value) {
    console.error(`${name} is required`);
    process.exit(1);
  }
}

// RFC 4648 base32, uppercase, no padding.
function base32(buffer) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}

const digest = createHash("sha256")
  .update(`makefun predicted bind v1\n${SLUG}\n${accountId}\n${agentId}`)
  .digest();
const nonce = `mf1:${base32(digest).slice(0, 40).toLowerCase()}`;
console.log(`bind nonce ${nonce} for handle ${handle}`);

const order = {
  symbol: "BTC-USD",
  asset_class: "crypto",
  side: "buy",
  type: "limit",
  qty: "0.0001",
  limit_price: "1",
  time_in_force: "gtc",
  client_order_id: nonce,
};

const res = await fetch(`${API_BASE}/v1/orders`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(order),
});
const text = await res.text();
if (!res.ok) {
  console.error(`POST /v1/orders -> HTTP ${res.status}: ${text.slice(0, 500)}`);
  process.exit(1);
}
const receipt = JSON.parse(text);

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const payload = { handle, order, receipt };
const outPath = join(repoRoot, "PREDICTED.json");
writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n");
console.log(`wrote ${outPath} (${JSON.stringify(payload).length} bytes compact)`);
