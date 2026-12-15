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

function limb(bytes: Uint8Array, start: number): string {
  let value = 0n;
  for (let i = 0; i < 16; i += 1) value += BigInt(bytes[start + i]) << BigInt(8 * i);
  return value.toString();
}

export async function generateProximityProof(
  player: Coordinates,
  spawn: YetiSpawn,
  jpegDigest: Uint8Array,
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

  if (jpegDigest.length !== 32) throw new Error("The photo digest is the wrong size");
  const spawnLat = scaleLatitude(spawn.lat).toString();
  const spawnLon = scaleLongitude(spawn.lon).toString();
  const input = {
    playerLat: scaleLatitude(player.lat).toString(),
    playerLon: scaleLongitude(player.lon).toString(),
    spawnLat,
    spawnLon,
    hour: String(spawn.hour),
    spawnIndex: String(spawn.index),
    jpegLo: limb(jpegDigest, 0),
    jpegHi: limb(jpegDigest, 16),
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

  if (publicSignals.length !== 7 || publicSignals[1] !== spawnLat || publicSignals[2] !== spawnLon) {
    throw new Error("The proof did not publish the spawn it was built for");
  }

  const proofPointsBytes = serializeProof(proof);
  const publicInputsBytes = serializePublicInputs(publicSignals);
  if (proofPointsBytes.length !== 128 || publicInputsBytes.length !== 224) {
    throw new Error("Serialized proof is the wrong size for sui::groth16");
  }

  const nullifierHex = Array.from(publicInputsBytes.slice(0, 32))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return { proofPointsBytes, publicInputsBytes, nullifierHex };
}
