# Go Yetis

A mobile web game. A player walks to a public place and catches a Yeti on Sui testnet.

Follow [Run it locally from zero](#run-it-locally-from-zero) if you are setting the game up. [For players](#for-players) is only for someone who already has the site open.

Every command below starts from the repository root unless the step says to change directory. On macOS, use Terminal. On Linux, use any shell.

## Run it locally from zero

You need four tools: Node.js 22, pnpm, circom 2.1.6 or newer, and the Sui command line. The first Sui publish also needs git and a network connection, because it downloads the Sui framework.

### 1. Install Node.js and pnpm

Install Node.js 22 from <https://nodejs.org> and pnpm from <https://pnpm.io/installation>. In a new terminal:

```bash
node --version
pnpm --version
```

`node` should start with `v22`. `pnpm` should print a version.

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

The Sui network for the new photo is testnet inside the page code. These ids choose the contract you published. They do not switch the mint to mainnet.

The Yetis on the map are the existing Mystic Yetis collection on Sui mainnet. There are 5,555 of them. The place and the hour choose which one appears, and the page loads that Yeti's real artwork. The mint does not create another Yeti and does not move the original. It stores the AR photo on Walrus and records which Mystic Yeti was in the picture.

### 10. Start the page

```bash
pnpm dev
```

Open <http://localhost:3000>.

Allow location when the browser asks. The map and the Yetis use that position. Walk to a Yeti until the sheet says "in range".

### Open it on a phone

The camera, the compass, and location need HTTPS. A phone cannot use `http://192.168.x.x:3000` for those. iOS refuses them on plain HTTP. Use a tunnel that gives the dev server an https address.

Cloudflare Quick Tunnel does this without an account:

1. Install `cloudflared`. On a Mac: `brew install cloudflared`. On other systems, use the downloads at <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/>.
2. Leave `pnpm dev` running. In a second terminal, from the repo root:

```bash
cloudflared tunnel --url http://localhost:3000
```

3. Copy the `https://….trycloudflare.com` address from that terminal.
4. Open that address in the phone's browser.

The address changes every time you start the tunnel. It stays public until you stop the command.

If you already use ngrok, `ngrok http 3000` does the same job. Open the https address it prints.

On the phone, allow location. Tap a Yeti, then **Look at this Yeti**, and allow the camera. On an iPhone, also allow motion when it asks. That is the compass, and the Yeti stays on its real spot only when the phone reports which way you are facing. Android Chrome can install the page from the browser menu. On an iPhone, use Share, then Add to Home Screen. The page also works in the browser tab.

### 11. Catch one

1. Tap **Wallet**.
2. Tap **Use a demo wallet**. Wait until it finishes funding. That wallet asks the testnet faucet for its own coins.
3. Tap the Yeti again if the sheet closed.
4. Tap **Take a photo**. Point the phone at the Yeti's spot. Its real artwork stands there. Turn away and it leaves the picture. Tap **Take photo**.
5. Tap **Share photo** if you want to post it. The share sheet includes the picture and the text `#MysticYetis`. Instagram often keeps the picture and drops the caption, so the tag may need to be added again in that app.
6. Look at the picture. The page tells you it will be public. Tap **Mint this public photo**. The first proof can take a little while. The button then says it is saving the photo to Walrus, then minting it. The mint does not run if Walrus does not take the file, or if the file still has camera metadata.
7. A successful mint shows a link to the testnet transaction. Tap **Photos** to see the picture.

The photo is the thing you receive. The Mystic Yeti in it stays with its owner. The page redraws the picture before the upload and refuses to send it if camera metadata is still present. The transaction does not include the player's coordinates or the coordinates of the spot.

If the button says the proving files are not in this build, the proof-file step above did not finish. Run `pnpm setup:zk` again, then restart `pnpm dev`.

If it says to set `NEXT_PUBLIC_PACKAGE_ID` and `NEXT_PUBLIC_REGISTRY_ID`, step 9 was skipped or the dev server was started before you saved `web/.env.local`. Save the file and start `pnpm dev` again.

## For players

Open the site on a phone and allow location. Mystic Yetis are at public places near you. The place and the hour decide which of the 5,555 appears. Walk to one. Within 30 meters, photograph it.

Point the camera at the Yeti's spot and its artwork appears there. Turn away and it leaves the picture. Share the photo if you want. The caption tags `#MysticYetis`.

Minting saves that picture after you have seen it and been told it will be public. The phone checks that you are close enough. The transaction carries the proof, the Walrus id of the photo, and which Mystic Yeti was in it. It does not carry your coordinates or the coordinates of the spot. You do not receive a new Yeti, and the original stays with its owner.

The picture itself can still show the street and the people in it, and anyone with the blob id can fetch it. The map tiles and the place search see a rough area around you and your IP address. They do not receive a precise GPS point.

Tap **Wallet**, then either connect a wallet or tap **Use a demo wallet**.

You do not install Node, circom, or Sui. You do not build proof files or publish a contract.
