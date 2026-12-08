import type { Coordinates } from "../geo/distance";
import type { YetiSpawn } from "../spawns/types";
import { serializeProof, serializePublicInputs, type SnarkProof } from "./arkworks";
import { scaleLatitude, scaleLongitude } from "./encode";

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
  let wasm: Response;
  try {
    wasm = await fetch(ZK_WASM_URL);
  } catch {
    throw new Error("Could not download the proof file from this site.");
  }
  if (!wasm.ok) {
    throw new Error("The proving files are not in this build yet. Run pnpm setup:zk.");
  }

  const input = {
    playerLat: scaleLatitude(player.lat).toString(),
    playerLon: scaleLongitude(player.lon).toString(),
    playerSalt: randomSalt().toString(),
    spawnLat: scaleLatitude(spawn.lat).toString(),
    spawnLon: scaleLongitude(spawn.lon).toString(),
  };

  let proof: SnarkProof;
  let publicSignals: string[];
  try {
    const snarkjs = await import("snarkjs");
    const proved = await snarkjs.groth16.fullProve(input, ZK_WASM_URL, ZK_ZKEY_URL);
    proof = proved.proof as SnarkProof;
    publicSignals = proved.publicSignals;
  } catch (error) {
    if (error instanceof Error && error.message === "Failed to fetch") {
      throw new Error("Could not download the proof file from this site.");
    }
    throw error;
  }

  if (publicSignals.length !== 1) {
    throw new Error(`Expected 1 public signal, got ${publicSignals.length}`);
  }

  const proofPointsBytes = serializeProof(proof);
  const publicInputsBytes = serializePublicInputs(publicSignals);
  if (proofPointsBytes.length !== 128 || publicInputsBytes.length !== 32) {
    throw new Error("Serialized proof is the wrong size for sui::groth16");
  }

  const nullifierHex = Array.from(publicInputsBytes.slice(0, 32))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return { proofPointsBytes, publicInputsBytes, nullifierHex };
}
