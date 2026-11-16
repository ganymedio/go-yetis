#!/usr/bin/env bash
# Compile the proximity circuit and build a Groth16 zkey Sui can verify.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/web/public/zk"
mkdir -p "$OUT"

if ! command -v circom >/dev/null 2>&1; then
  echo "circom is not on PATH. Install v2.1.6 or newer, then rerun pnpm setup:zk." >&2
  exit 1
fi

circom "$ROOT/circuits/proximity.circom" --r1cs --wasm --sym -o "$OUT" -l "$ROOT/node_modules"
cp "$OUT/proximity_js/proximity.wasm" "$OUT/proximity.wasm"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
# The circuit is a few thousand constraints. 2^14 is enough for a dev ceremony.
pnpm exec snarkjs powersoftau new bn128 14 "$WORK/pot_0000.ptau"
pnpm exec snarkjs powersoftau contribute "$WORK/pot_0000.ptau" "$WORK/pot_0001.ptau" \
  --name="go-yetis" -e="$(openssl rand -hex 32)"
pnpm exec snarkjs powersoftau prepare phase2 "$WORK/pot_0001.ptau" "$WORK/pot_final.ptau"
pnpm exec snarkjs groth16 setup "$OUT/proximity.r1cs" "$WORK/pot_final.ptau" "$OUT/proximity_final.zkey"
pnpm exec snarkjs zkey export verificationkey "$OUT/proximity_final.zkey" "$OUT/verification_key.json"
echo "Wrote $OUT/proximity.wasm, proximity_final.zkey, and verification_key.json"
echo "Next: pnpm export:vk"
