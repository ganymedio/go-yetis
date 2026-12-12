import { SuiGrpcClient } from "@mysten/sui/grpc";
import { walrus } from "@mysten/walrus";
import { NETWORKS } from "exifaway/networks";
import { WALRUS_EPOCHS, type WalrusPayer } from "./client";

const MAINNET_RELAY = "https://upload-relay.mainnet.walrus.space";

/** Mainnet has no public publisher. The wallet pays WAL, and the upload relay writes the blob. */
export async function uploadWithWallet(bytes: Uint8Array, payer: WalrusPayer): Promise<string> {
  const client = new SuiGrpcClient({
    network: "mainnet",
    baseUrl: NETWORKS.mainnet.fullnode,
  }).$extend(
    walrus({
      wasmUrl: "/walrus_wasm_bg.wasm",
      uploadRelay: {
        host: MAINNET_RELAY,
        sendTip: { max: 10_000_000 },
      },
    }),
  );
  const flow = client.walrus.writeBlobFlow({ blob: bytes });
  await flow.encode();
  const registerTx = flow.register({
    epochs: WALRUS_EPOCHS,
    deletable: true,
    owner: payer.address,
  });
  const registered = await payer.submit(registerTx);
  await flow.upload({ digest: registered });
  const certifyTx = flow.certify();
  await payer.submit(certifyTx);
  const stored = await flow.getBlob();
  if (!stored.blobId) throw new Error("Walrus did not return a blob id.");
  return stored.blobId;
}
