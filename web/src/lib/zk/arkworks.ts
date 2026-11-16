import { bn254 } from "@noble/curves/bn254";
import { concatBytes, fieldToLe32 } from "./encode";

/**
 * Byte layout expected by Sui's BN254 Groth16 verifier.
 *
 * `sui::groth16` calls `fastcrypto_zkp::bn254::api::verify_groth16_in_bytes`,
 * which deserializes:
 * - proof points with `ark_groth16::Proof::<Bn254>::deserialize_compressed`
 *   (G1 32 bytes, G2 64 bytes, G1 32 bytes)
 * - each public input with `Fr::deserialize_compressed` (32-byte little endian)
 * - the verifying key with `ark_groth16::VerifyingKey::<Bn254>::deserialize_compressed`
 *
 * Arkworks stores the sign bit in the top bit of the compressed encoding when
 * the y coordinate is lexicographically larger than its negation. That is not
 * the SEC1 parity bit.
 */

const FP_ORDER = bn254.fields.Fp.ORDER;

export interface SnarkG1 {
  0: string;
  1: string;
  2: string;
}

export interface SnarkG2 {
  0: [string, string];
  1: [string, string];
  2: [string, string];
}

export interface SnarkProof {
  pi_a: SnarkG1;
  pi_b: SnarkG2;
  pi_c: SnarkG1;
}

export interface SnarkVerifyingKey {
  vk_alpha_1: SnarkG1;
  vk_beta_2: SnarkG2;
  vk_gamma_2: SnarkG2;
  vk_delta_2: SnarkG2;
  IC: SnarkG1[];
}

interface Fp2 {
  c0: bigint;
  c1: bigint;
}

function negate(value: bigint): bigint {
  return value === 0n ? 0n : FP_ORDER - value;
}

function compare(left: bigint, right: bigint): number {
  if (left === right) return 0;
  return left > right ? 1 : -1;
}

/** True when y is the lexicographically larger root, which sets Arkworks bit 7. */
function yIsLarger(y: bigint): boolean {
  return y > (FP_ORDER - 1n) / 2n;
}

function fp2IsLarger(y: Fp2): boolean {
  const negative = { c0: negate(y.c0), c1: negate(y.c1) };
  const high = compare(y.c1, negative.c1);
  if (high !== 0) return high > 0;
  return compare(y.c0, negative.c0) > 0;
}

export function affineG1(point: SnarkG1): { x: bigint; y: bigint } {
  const x = BigInt(point[0]);
  const y = BigInt(point[1]);
  const z = BigInt(point[2]);
  if (z === 1n) return { x, y };
  const affine = new bn254.G1.ProjectivePoint(x, y, z).toAffine();
  return { x: affine.x, y: affine.y };
}

function onCurveG2(x: Fp2, y: Fp2): boolean {
  try {
    bn254.G2.ProjectivePoint.fromAffine({ x, y });
    return true;
  } catch {
    return false;
  }
}

/**
 * snarkjs JSON stores Fp2 as [c0, c1]. The Solidity exporter swaps that pair
 * for the EVM precompile, so we accept whichever order lands on the curve.
 */
export function affineG2(point: SnarkG2): { x: Fp2; y: Fp2 } {
  const candidates = [
    {
      x: { c0: BigInt(point[0][0]), c1: BigInt(point[0][1]) },
      y: { c0: BigInt(point[1][0]), c1: BigInt(point[1][1]) },
    },
    {
      x: { c0: BigInt(point[0][1]), c1: BigInt(point[0][0]) },
      y: { c0: BigInt(point[1][1]), c1: BigInt(point[1][0]) },
    },
  ];
  for (const candidate of candidates) {
    if (onCurveG2(candidate.x, candidate.y)) return candidate;
  }
  throw new Error("G2 point is not on BN254");
}

export function serializeG1(x: bigint, y: bigint): Uint8Array {
  bn254.G1.ProjectivePoint.fromAffine({ x, y });
  const out = fieldToLe32(x);
  if (yIsLarger(y)) out[31] |= 0x80;
  return out;
}

export function serializeG2(x: Fp2, y: Fp2): Uint8Array {
  bn254.G2.ProjectivePoint.fromAffine({ x, y });
  const out = new Uint8Array(64);
  out.set(fieldToLe32(x.c0), 0);
  out.set(fieldToLe32(x.c1), 32);
  if (fp2IsLarger(y)) out[63] |= 0x80;
  return out;
}

export function serializeProof(proof: SnarkProof): Uint8Array {
  const a = affineG1(proof.pi_a);
  const b = affineG2(proof.pi_b);
  const c = affineG1(proof.pi_c);
  return concatBytes([
    serializeG1(a.x, a.y),
    serializeG2(b.x, b.y),
    serializeG1(c.x, c.y),
  ]);
}

export function serializeVerifyingKey(vk: SnarkVerifyingKey): Uint8Array {
  const alpha = affineG1(vk.vk_alpha_1);
  const beta = affineG2(vk.vk_beta_2);
  const gamma = affineG2(vk.vk_gamma_2);
  const delta = affineG2(vk.vk_delta_2);
  const length = new Uint8Array(8);
  new DataView(length.buffer).setBigUint64(0, BigInt(vk.IC.length), true);
  const ic = vk.IC.map((point) => {
    const affine = affineG1(point);
    return serializeG1(affine.x, affine.y);
  });
  return concatBytes([
    serializeG1(alpha.x, alpha.y),
    serializeG2(beta.x, beta.y),
    serializeG2(gamma.x, gamma.y),
    serializeG2(delta.x, delta.y),
    length,
    ...ic,
  ]);
}

export function serializePublicInputs(signals: string[]): Uint8Array {
  return concatBytes(signals.map((signal) => fieldToLe32(BigInt(signal))));
}
