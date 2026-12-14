// Turn WAL sitting on the deploy address into a coin object.
// Slush deposits sends onto the address balance. Walrus only spends a coin.
const deploy = "0x942db572b4d59fa2af760fdc4f6985725c82028d080935a1599f7d5c39c9f10b";
const walType = "0x356a26eb9e012a68958082340d4c4116e7f55615cf27affcff209cf0ae544f59::wal::WAL";

const response = await fetch("https://graphql.mainnet.sui.io/graphql", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    query: `query {
      address(address: "${deploy}") {
        wal: balance(coinType: "${walType}") { addressBalance }
        objects(filter: { type: "0x2::coin::Coin" }, first: 10) {
          nodes { address version digest contents { type { repr } json } }
        }
      }
    }`,
  }),
});
const payload = await response.json();
const account = payload.data?.address;
const addressBalance = BigInt(account?.wal?.addressBalance ?? "0");
if (addressBalance === 0n) {
  console.error("WAL address balance is already a coin.");
  process.exit(0);
}

const gas = (account.objects?.nodes ?? [])
  .map((node) => ({
    objectId: node.address,
    version: String(node.version),
    digest: node.digest,
    type: node.contents?.type?.repr ?? "",
    balance: BigInt(node.contents?.json?.balance ?? "0"),
  }))
  .filter((coin) => coin.type.endsWith("::sui::SUI") && coin.balance >= 20_000_000n)
  .sort((a, b) => (a.balance > b.balance ? -1 : 1))[0];
if (!gas) {
  console.error("The deploy wallet needs a SUI coin to turn the WAL balance into a coin.");
  process.exit(1);
}

const { SuiGrpcClient } = await import("@mysten/sui/grpc");
const { Transaction } = await import("@mysten/sui/transactions");
const client = new SuiGrpcClient({
  network: "mainnet",
  baseUrl: "https://fullnode.mainnet.sui.io:443",
});
const tx = new Transaction();
tx.setSender(deploy);
tx.setGasBudget(20_000_000n);
tx.setGasPayment([{ objectId: gas.objectId, version: gas.version, digest: gas.digest }]);
tx.transferObjects([tx.coin({ type: walType, balance: addressBalance, useGasCoin: false })], deploy);
const bytes = await tx.build({ client });
console.error(`Turning ${addressBalance} FROST of WAL into a coin.`);
process.stdout.write(Buffer.from(bytes).toString("base64"));
