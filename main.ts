// Arus Momentum — entrypoint for the make.fun predicted-crypto-race-02 bounty.
//
// The graded artifact is PREDICTED.json: the signed bind receipt that ties
// this repository to the paper-trading agent "Arus Momentum" on predicted.gg.
// This program copies that file from the bot directory into the output
// directory, byte for byte, so the grader sees exactly what the bind step
// produced. It is deterministic and offline: no network, no clock, no
// randomness — running it twice yields identical bytes.

import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// In the grader the repo is mounted at /bot and results go to /output.
// Locally both can be overridden for the byte-identical double-run check.
const botDir = process.env.MAKEFUN_BOT_DIR ?? (existsSync("/bot") ? "/bot" : here);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const source = join(botDir, "PREDICTED.json");
if (!existsSync(source)) {
  console.error(`PREDICTED.json not found in ${botDir}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
copyFileSync(source, join(outDir, "PREDICTED.json"));
console.log(`copied PREDICTED.json -> ${join(outDir, "PREDICTED.json")}`);
