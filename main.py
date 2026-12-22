#!/usr/bin/env python3
"""Arus Momentum — Python twin of main.ts.

Copies PREDICTED.json (the signed bind receipt for the predicted.gg paper
agent) from the bot directory to the output directory, byte for byte.
Deterministic and offline: stdlib only, no network, no clock reads.
"""

import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def main() -> int:
    bot_dir = os.environ.get("MAKEFUN_BOT_DIR") or ("/bot" if os.path.isdir("/bot") else HERE)
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR") or "/output"

    source = os.path.join(bot_dir, "PREDICTED.json")
    if not os.path.isfile(source):
        print(f"PREDICTED.json not found in {bot_dir}", file=sys.stderr)
        return 1

    os.makedirs(out_dir, exist_ok=True)
    dest = os.path.join(out_dir, "PREDICTED.json")
    shutil.copyfile(source, dest)
    print(f"copied PREDICTED.json -> {dest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
