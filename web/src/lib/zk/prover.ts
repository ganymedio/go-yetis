import type { Coordinates } from "../geo/distance";
import type { YetiSpawn } from "../spawns/types";
import { serializeProof, serializePublicInputs, type SnarkProof } from "./arkworks";
import {
  cosineForScaledLatitude,
  MAX_DIST_SQ,
  scaleLatitude,
  scaleLongitude,
} from "./encode";

export const ZK_WASM_URL = "/zk/proximity.wasm";
export const ZK_ZKEY_URL = "/zk/proximity_final.zkey";

export interface SuiProofPayload {
  proofPointsBytes: Uint8Array;
  publicInputsBytes: Uint8Array;
  nullifierHex: string;
}

export function preloadProver(): void {
  if (typeof window === "undefined") return;
  void import("snarkjs");
  void fetch(ZK_WASM_URL);
  void fetch(ZK_ZKEY_URL);
}

function randomSalt(): bigint {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let salt = 0n;
  for (const byte of bytes) salt = (salt << 8n) + BigInt(byte);
  return salt;
}

export async function generateProximityProof(
  player: Coordinates,
  spawn: YetiSpawn,
): Promise<SuiProofPayload> {
  const wasm = await fetch(ZK_WASM_URL);
  if (!wasm.ok) {
    throw new Error("The proving files are not in this build yet. Run pnpm setup:zk.");
  }

  const spawnLat = scaleLatitude(spawn.lat);
  const spawnLon = scaleLongitude(spawn.lon);
  const input = {
    playerLat: scaleLatitude(player.lat).toString(),
    playerLon: scaleLongitude(player.lon).toString(),
    playerSalt: randomSalt().toString(),
    spawnLat: spawnLat.toString(),
    spawnLon: spawnLon.toString(),
    spawnId: BigInt(spawn.id).toString(),
    cosLatScaled: BigInt(cosineForScaledLatitude(spawnLat)).toString(),
    maxDistSq: MAX_DIST_SQ.toString(),
  };

  const snarkjs = await import("snarkjs");
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    ZK_WASM_URL,
    ZK_ZKEY_URL,
  );

  if (publicSignals.length !== 6) {
    throw new Error(`Expected 6 public signals, got ${publicSignals.length}`);
  }
  if (
    publicSignals[1] !== input.spawnLat ||
    publicSignals[2] !== input.spawnLon ||
    publicSignals[3] !== input.spawnId ||
    publicSignals[4] !== input.cosLatScaled ||
    publicSignals[5] !== input.maxDistSq
  ) {
    throw new Error("Groth16 public signal order does not match the Sui contract");
  }

  const proofPointsBytes = serializeProof(proof as SnarkProof);
  const publicInputsBytes = serializePublicInputs(publicSignals);
  if (proofPointsBytes.length !== 128 || publicInputsBytes.length !== 192) {
    throw new Error("Serialized proof is the wrong size for sui::groth16");
  }

  const nullifierHex = Array.from(publicInputsBytes.slice(0, 32))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return { proofPointsBytes, publicInputsBytes, nullifierHex };
}
