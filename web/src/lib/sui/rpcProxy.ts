import { bcs } from "@mysten/sui/bcs";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { fromBase64 } from "@mysten/sui/utils";
import { NETWORKS, resolveSuiNetwork, type SuiNetworkName } from "exifaway/networks";
import { explorerTxUrl, suiConfig } from "./config";

const SUI_COIN = "0x2::sui::SUI";
const DRY_RUN_GAS_PRICE = 1000n;
const DRY_RUN_GAS_BUDGET = 1_000_000_000n;

const clients = new Map<SuiNetworkName, SuiGrpcClient>();

function grpcClient(network: SuiNetworkName): SuiGrpcClient {
  const existing = clients.get(network);
  if (existing) return existing;
  const created = new SuiGrpcClient({
    network,
    baseUrl: NETWORKS[network].fullnode,
  });
  clients.set(network, created);
  return created;
}

interface RpcRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface MoveType {
  reference: "immutable" | "mutable" | null;
  body: MoveTypeBody;
}

interface MoveTypeBody {
  $kind: string;
  vector?: MoveTypeBody;
  index?: number;
  datatype?: { typeName?: string; typeParameters?: MoveTypeBody[] };
}

interface Effects {
  status?: { success?: boolean; error?: { description?: string } };
  gasUsed?: {
    computationCost?: bigint | string;
    storageCost?: bigint | string;
    storageRebate?: bigint | string;
    nonRefundableStorageFee?: bigint | string;
  };
  bcs?: { value?: Uint8Array };
  transactionDigest?: string;
}

function decodeRpcMessage(message: string): string {
  if (!message.includes("%")) return message;
  try {
    return decodeURIComponent(message);
  } catch {
    return message;
  }
}

function text(value: bigint | string | undefined): string {
  return value == null ? "0" : value.toString();
}

function describe(value: unknown): string {
  return JSON.stringify(value, (_, item) => (typeof item === "bigint" ? item.toString() : item));
}

function jsonEffects(effects: Effects | undefined) {
  const success = effects?.status?.success === true;
  const gas = effects?.gasUsed;
  return {
    status: success
      ? { status: "success" }
      : {
          status: "failure",
          error: effects?.status?.error ? describe(effects.status.error) : "Sui rejected the transaction",
        },
    gasUsed: {
      computationCost: text(gas?.computationCost),
      storageCost: text(gas?.storageCost),
      storageRebate: text(gas?.storageRebate),
      nonRefundableStorageFee: text(gas?.nonRefundableStorageFee),
    },
    transactionDigest: effects?.transactionDigest,
  };
}

const MoveObjectBcs = bcs.struct("MoveObject", {
  dataKind: bcs.u8(),
  objectKind: bcs.u8(),
  address: bcs.Address,
  module: bcs.string(),
  name: bcs.string(),
  typeParams: bcs.vector(bcs.u8()),
  hasPublicTransfer: bcs.bool(),
  version: bcs.u64(),
  contents: bcs.vector(bcs.u8()),
});

const YetiPhotoBcs = bcs.struct("YetiPhoto", {
  id: bcs.Address,
  name: bcs.string(),
  rarity: bcs.string(),
  character: bcs.string(),
  walrus_blob_id: bcs.string(),
  mystic_number: bcs.u64(),
  mystic_object: bcs.Address,
  jpeg_digest: bcs.vector(bcs.u8()),
});

export function yetiPhotoFields(bytes: Uint8Array): Record<string, string> | null {
  const object = MoveObjectBcs.parse(bytes);
  if (object.name !== "YetiPhoto") return null;
  const photo = YetiPhotoBcs.parse(Uint8Array.from(object.contents));
  return {
    name: photo.name,
    rarity: photo.rarity,
    character: photo.character,
    walrus_blob_id: photo.walrus_blob_id,
    mystic_number: photo.mystic_number.toString(),
    mystic_object: photo.mystic_object,
  };
}

function jsonOwner(owner: unknown): unknown {
  if (!owner || typeof owner !== "object") return null;
  const value = owner as { $kind?: string; AddressOwner?: string; ObjectOwner?: string; Shared?: { initialSharedVersion?: string }; ConsensusAddressOwner?: { owner?: string; startVersion?: string } };
  if (value.$kind === "Shared") return { Shared: { initial_shared_version: value.Shared?.initialSharedVersion } };
  if (value.$kind === "AddressOwner") return { AddressOwner: value.AddressOwner };
  if (value.$kind === "ObjectOwner") return { ObjectOwner: value.ObjectOwner };
  if (value.$kind === "Immutable") return { Immutable: true };
  if (value.$kind === "ConsensusAddressOwner") {
    return { ConsensusAddressOwner: { owner: value.ConsensusAddressOwner?.owner, start_version: value.ConsensusAddressOwner?.startVersion } };
  }
  return null;
}

function jsonMoveBody(body: MoveTypeBody): unknown {
  switch (body.$kind) {
    case "address":
      return "Address";
    case "bool":
      return "Bool";
    case "u8":
      return "U8";
    case "u16":
      return "U16";
    case "u32":
      return "U32";
    case "u64":
      return "U64";
    case "u128":
      return "U128";
    case "u256":
      return "U256";
    case "vector":
      return { Vector: body.vector ? jsonMoveBody(body.vector) : "U8" };
    case "typeParameter":
      return { TypeParameter: body.index ?? 0 };
    case "datatype": {
      const [address = "0x0", module = "", name = ""] = (body.datatype?.typeName ?? "").split("<")[0]?.split("::") ?? [];
      return {
        Struct: {
          address,
          module,
          name,
          typeArguments: (body.datatype?.typeParameters ?? []).map(jsonMoveBody),
        },
      };
    }
    default:
      return "U8";
  }
}

function jsonMoveType(type: MoveType): unknown {
  const body = jsonMoveBody(type.body);
  if (type.reference === "immutable") return { Reference: body };
  if (type.reference === "mutable") return { MutableReference: body };
  return body;
}

async function simulate(transaction: Uint8Array, client: SuiGrpcClient): Promise<Effects | undefined> {
  const { response } = await client.transactionExecutionService.simulateTransaction({
    transaction: { bcs: { value: transaction } },
    readMask: { paths: ["transaction.effects"] },
  });
  return response.transaction?.effects as Effects | undefined;
}

function kindAsTransaction(kindBytes: Uint8Array, sender: string, gasPrice: bigint): Uint8Array {
  const kind = bcs.TransactionKind.parse(kindBytes);
  return bcs.TransactionData.serialize({
    V1: {
      kind,
      sender,
      gasData: { payment: [], owner: sender, price: gasPrice, budget: DRY_RUN_GAS_BUDGET },
      expiration: { None: true },
    },
  }).toBytes();
}

async function handle(method: string, params: unknown[], network: SuiNetworkName): Promise<unknown> {
  const client = grpcClient(network);
  if (method === "suix_getReferenceGasPrice") {
    const price = await client.core.getReferenceGasPrice();
    return price.referenceGasPrice ?? "1000";
  }
  if (method === "sui_getAddressGasContext") {
    const result = await client.ledgerService.getEpoch({
      readMask: { paths: ["epoch", "reference_gas_price"] },
    });
    const headers = result.headers as Record<string, string>;
    const epoch = result.response.epoch?.epoch?.toString();
    const chainId = headers["x-sui-chain-id"];
    const gasPrice = result.response.epoch?.referenceGasPrice?.toString() ?? "1000";
    if (!epoch || !chainId) throw new Error("Sui did not return the current testnet epoch.");
    return { epoch, chainId, gasPrice };
  }
  if (method === "sui_multiGetObjects") {
    const ids = params[0] as string[];
    const page = await client.core.getObjects({ objectIds: ids });
    return page.objects.map((object) => {
      if (object instanceof Error) return { error: { code: "notFound", message: object.message } };
      return {
        data: {
          objectId: object.id,
          version: object.version,
          digest: object.digest,
          owner: jsonOwner(object.owner),
          type: object.type,
        },
      };
    });
  }
  if (method === "suix_getOwnedObjects") {
    const owner = String(params[0] ?? "");
    const query = (params[1] ?? {}) as { filter?: { StructType?: string } };
    const cursor = typeof params[2] === "string" ? params[2] : undefined;
    const page = await client.core.getOwnedObjects({
      address: owner,
      type: query.filter?.StructType,
      cursor,
    });
    const data = await Promise.all(
      page.objects.map(async (object) => {
        const raw = new Uint8Array(await object.content);
        const fields = yetiPhotoFields(raw);
        return {
          data: {
            objectId: object.id,
            version: object.version,
            digest: object.digest,
            type: object.type,
            owner: jsonOwner(object.owner),
            content: fields
              ? { dataType: "moveObject", type: object.type, hasPublicTransfer: true, fields }
              : null,
          },
        };
      }),
    );
    return { data, nextCursor: page.cursor, hasNextPage: page.hasNextPage };
  }
  if (method === "suix_getAllBalances") {
    const owner = String(params[0] ?? "");
    const page = await client.core.getAllBalances({ address: owner });
    return page.balances.map((balance) => ({
      coinType: balance.coinType,
      coinObjectCount: 0,
      totalBalance: balance.balance,
      lockedBalance: {},
    }));
  }
  if (method === "suix_getCoins") {
    const owner = String(params[0] ?? "");
    const coinType = typeof params[1] === "string" && params[1] ? params[1] : SUI_COIN;
    const cursor = typeof params[2] === "string" ? params[2] : undefined;
    const page = await client.core.getCoins({ address: owner, coinType, cursor });
    return {
      data: page.objects.map((coin) => ({
        coinType,
        coinObjectId: coin.id,
        version: coin.version,
        digest: coin.digest,
        balance: coin.balance ?? "0",
      })),
      nextCursor: page.cursor,
      hasNextPage: page.hasNextPage,
    };
  }
  if (method === "sui_getNormalizedMoveFunction") {
    const [packageId, moduleName, name] = params as string[];
    const result = await client.core.getMoveFunction({ packageId, moduleName, name });
    const fn = result.function;
    return {
      visibility: fn.visibility === "public" ? "Public" : fn.visibility === "friend" ? "Friend" : "Private",
      isEntry: fn.isEntry,
      typeParameters: fn.typeParameters,
      parameters: (fn.parameters as MoveType[]).map(jsonMoveType),
      return: (fn.returns as MoveType[]).map(jsonMoveType),
    };
  }
  if (method === "sui_devInspectTransactionBlock") {
    const sender = String(params[0] ?? "");
    const kind = fromBase64(String(params[1] ?? ""));
    const gasPrice = params[2] == null ? DRY_RUN_GAS_PRICE : BigInt(String(params[2]));
    return { effects: jsonEffects(await simulate(kindAsTransaction(kind, sender, gasPrice), client)) };
  }
  if (method === "sui_dryRunTransactionBlock") {
    return { effects: jsonEffects(await simulate(fromBase64(String(params[0] ?? "")), client)) };
  }
  if (method === "sui_executeTransactionBlock") {
    const signatures = (Array.isArray(params[1]) ? params[1] : [params[1]]).map((signature) => String(signature));
    const { response } = await client.transactionExecutionService.executeTransaction({
      transaction: { bcs: { value: fromBase64(String(params[0] ?? "")) } },
      signatures: signatures.map((signature) => ({
        bcs: { value: fromBase64(signature) },
        signature: { oneofKind: undefined },
      })),
      // ExecuteTransaction checks this mask against ExecutedTransaction.
      // `transaction.effects` is valid for simulate and rejected here once the signature parses.
      readMask: { paths: ["digest", "effects.bcs", "effects.status", "effects.transaction_digest"] },
    });
    const executed = response.transaction;
    const effects = executed?.effects as Effects | undefined;
    const digest = executed?.digest || effects?.transactionDigest;
    if (!digest) throw new Error("Sui did not return a transaction digest.");
    if (effects?.status?.success === false) {
      const reason = effects.status.error?.description || (effects.status.error ? describe(effects.status.error) : "Sui rejected the transaction");
      throw new Error(`The transaction failed on Sui ${network}: ${reason}. ${explorerTxUrl(digest, network)}`);
    }
    const raw = effects?.bcs?.value;
    if (!raw?.length) throw new Error(`Sui returned no effects for this transaction. ${explorerTxUrl(digest)}`);
    return { digest, rawEffects: Array.from(raw) };
  }
  throw new Error(`Sui method ${method} is not available on the public fullnode.`);
}

export async function callSui(method: string, params: unknown[], network: SuiNetworkName = suiConfig.network): Promise<unknown> {
  try {
    return await handle(method, params, resolveSuiNetwork(network));
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : "Sui request failed";
    throw new Error(decodeRpcMessage(rawMessage));
  }
}

export async function proxySuiRpc(body: string, network: SuiNetworkName = suiConfig.network): Promise<{ status: number; payload: unknown }> {
  let request: RpcRequest;
  try {
    request = JSON.parse(body) as RpcRequest;
  } catch {
    return { status: 400, payload: { error: "Bad request" } };
  }
  if (request.jsonrpc !== "2.0" || typeof request.method !== "string") {
    return { status: 400, payload: { error: "Bad request" } };
  }
  try {
    const result = await handle(request.method, Array.isArray(request.params) ? request.params : [], resolveSuiNetwork(network));
    return { status: 200, payload: { jsonrpc: "2.0", id: request.id ?? null, result } };
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : "Sui request failed";
    const message = decodeRpcMessage(rawMessage);
    return {
      status: 200,
      payload: { jsonrpc: "2.0", id: request.id ?? null, error: { code: -32603, message } },
    };
  }
}
