# Go Yetis

A mobile web game. A player walks to a public place and catches a Yeti on Sui testnet.

Follow [Run it locally from zero](#run-it-locally-from-zero) if you are setting the game up. [For players](#for-players) is only for someone who already has the site open.

Every command below starts from the repository root unless the step says to change directory. On macOS, use Terminal. On Linux, use any shell.

## Run it locally from zero

You need four tools: Node.js 22, pnpm, circom 2.1.6 or newer, and the Sui command line. The first Sui publish also needs git and a network connection, because it downloads the Sui framework.

### 1. Install Node.js and pnpm

Install Node.js 22 from <https://nodejs.org>. Close the terminal, open a new one, and check:

```bash
node --version
```

The version should start with `v22`. Then turn on pnpm. This repository is pinned to pnpm 12.21.0.

```bash
corepack enable
corepack prepare pnpm@12.21.0 --activate
pnpm --version
```

### 2. Install circom

circom compiles the closeness rules into the files the phone uses during a catch. Version 2.1.6 or newer is required.

Apple Silicon and any machine without a matching release binary: install Rust, then build circom.

```bash
curl --proto '=https' --tlsv1.2 https://sh.rustup.rs -sSf | sh
source "$HOME/.cargo/env"
git clone https://github.com/iden3/circom.git
cd circom
cargo install --path circom
cd ..
circom --version
```

`cargo install` can take several minutes. When it finishes, `circom --version` should print 2.1.6 or newer.

Linux x64 can instead download the release binary:

```bash
curl -L https://github.com/iden3/circom/releases/download/v2.2.3/circom-linux-amd64 -o circom
chmod +x circom
sudo mv circom /usr/local/bin/circom
circom --version
```

The published macOS binary is Intel-only. On Apple Silicon, use the Rust install above.

### 3. Install the Sui client

```bash
curl -sSfL https://raw.githubusercontent.com/MystenLabs/suiup/main/install.sh | sh
```

Close the terminal and open a new one so `suiup` is on your PATH. Then install the testnet client:

```bash
suiup install sui@testnet
sui --version
```

If `suiup` or `sui` is still not found, the installer printed a directory to add to your PATH. Add that line to your shell profile, open a new terminal, and run the two commands again.

### 4. Install the JavaScript dependencies

From the repository root:

```bash
pnpm install
```

### 5. Build the proof files

This is a one-time step for the person running the game. Players do not do it. It can take several minutes. It needs `circom` and `openssl` on your PATH.

```bash
pnpm setup:zk
pnpm export:vk
```

When this succeeds, these files exist:

- `web/public/zk/proximity.wasm`
- `web/public/zk/proximity_final.zkey`
- `web/public/zk/verification_key.json`
- `contracts/verifying_key.hex`

The page serves the first two to the phone. The `.hex` file is what you register on Sui in step 8. If `pnpm setup:zk` stops with "circom is not on PATH", repeat step 2 in a new terminal.

### 6. Create a testnet address

The first run of `sui client` creates a wallet and selects testnet. It also prints a recovery phrase. Save that phrase. Anyone with it controls this address.

```bash
sui client -y
sui client active-env
sui client active-address
```

`active-env` must print `testnet`. If it prints something else:

```bash
sui client switch --env testnet
sui client active-env
```

### 7. Get testnet SUI

Publishing spends testnet SUI. Those coins are free and have no money value. Request them twice so the address has enough for both transactions. Replace nothing here: the command reads your active address.

```bash
ADDRESS=$(sui client active-address)
curl --location --request POST "https://faucet.testnet.sui.io/v2/gas" \
  --header "Content-Type: application/json" \
  --data-raw "{\"FixedAmountRequest\":{\"recipient\":\"${ADDRESS}\"}}"
```

Wait a few seconds, run the same `curl` command a second time, then check the balance:

```bash
sui client balance
```

You want at least 2 SUI. The faucet rate-limits requests. If the second request is refused, wait and try again, or request once at <https://faucet.sui.io> with the address from `sui client active-address` and the network set to Testnet.

`sui client faucet` does not send testnet coins. Use the `curl` command above.

### 8. Publish the contract and register the checking key

The first publish downloads the Sui framework. That can take a few minutes.

```bash
cd contracts
sui move test
sui client publish --gas-budget 500000000 --json > publish.json
```

`sui move test` should pass. `publish.json` is the result of the publish. From the same `contracts` directory, print the two ids you need:

```bash
python3 - <<'PY'
import json
data = json.load(open("publish.json"))
for change in data["objectChanges"]:
    if change.get("type") == "published":
        print("PACKAGE_ID", change["packageId"])
    if str(change.get("objectType", "")).endswith("::go_yetis::AdminCap"):
        print("ADMIN_CAP", change["objectId"])
PY
```

Copy those two values. `PACKAGE_ID` starts with `0x` and is the package. `ADMIN_CAP` is the admin object. Then register the checking key. Paste your two values into this command. The hex file must be the one `pnpm export:vk` just wrote.

```bash
sui client call \
  --package PASTE_PACKAGE_ID \
  --module go_yetis \
  --function init_registry \
  --args PASTE_ADMIN_CAP "$(cat verifying_key.hex)" \
  --gas-budget 500000000 \
  --json > registry.json
```

Print the registry id:

```bash
python3 - <<'PY'
import json
data = json.load(open("registry.json"))
for change in data["objectChanges"]:
    if str(change.get("objectType", "")).endswith("::go_yetis::GameRegistry"):
        print("REGISTRY_ID", change["objectId"])
PY
```

`REGISTRY_ID` is the shared game object. Return to the repository root:

```bash
cd ..
```

If publish or the register call fails because the gas budget is too high for the coins you have, request faucet coins again and rerun that command. The admin object can only be used once. If the register call succeeded, do not run it again. If it failed before Sui accepted it, the same admin object can be used again.

### 9. Tell the page which contract to use

```bash
cp web/.env.example web/.env.local
```

Open `web/.env.local` and set the two ids from step 8. Leave the Walrus lines as they are. They already point at Walrus testnet.

```
NEXT_PUBLIC_PACKAGE_ID=0xYOUR_PACKAGE_ID
NEXT_PUBLIC_REGISTRY_ID=0xYOUR_REGISTRY_ID
NEXT_PUBLIC_WALRUS_PUBLISHER=https://publisher.walrus-testnet.walrus.space
NEXT_PUBLIC_WALRUS_AGGREGATOR=https://aggregator.walrus-testnet.walrus.space
```

The Sui network is testnet inside the page code. These ids choose the contract you published. They do not switch the page to mainnet.

### 10. Start the page

```bash
pnpm dev
```

Open <http://localhost:3000>. The terminal also prints a Network URL. A phone on the same Wi-Fi can use that URL.

On a computer, the page starts in the walk simulator at Central Park. Arrow keys or the N/E/S/W pad move you. Tap a Yeti, move until the sheet says "in range", then continue below.

On a phone, allow location. Walk to a Yeti until the sheet says "in range".

### 11. Catch one

1. Tap **Wallet**.
2. Tap **Use a demo wallet**. Wait until it finishes funding. That wallet asks the testnet faucet for its own coins.
3. Tap the Yeti again if the sheet closed.
4. Tap **Catch**. The first proof can take a little while. The button then says it is minting.
5. A successful catch shows a link to the testnet transaction. Tap **Yetis** to see it in the collection.

A photo is optional. Tap **Look at this Yeti**, point the phone at its spot, and the cartoon stands there. Turn away and it leaves the picture. The saved photo is that view, with the camera's location data removed. The catch still works with no photo.

If Catch says the proving files are not in this build, step 5 did not finish. Run `pnpm setup:zk` again, then restart `pnpm dev`.

If Catch says to set `NEXT_PUBLIC_PACKAGE_ID` and `NEXT_PUBLIC_REGISTRY_ID`, step 9 was skipped or the dev server was started before you saved `web/.env.local`. Save the file and start `pnpm dev` again.

## For players

Open the site on a phone and allow location. Yetis are at public places near you. Walk to one. Within 30 meters, tap catch.

The phone checks that you are close enough and sends that result to Sui. Your coordinates stay on the phone. A photo is optional. Point the camera at the Yeti's spot and it appears there. The page removes the camera's location data before storing the picture.

The Yeti is created on Sui testnet. Tap **Wallet**, then either connect a wallet or tap **Use a demo wallet**.

You do not install Node, circom, or Sui. You do not build proof files or publish a contract.
