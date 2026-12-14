# freeze

freeze checks that a Walrus Site is still the set of files you accepted.

It does two different jobs:

1. **The browser check.** A script published with the site saves a signed copy of the files. On a later visit, the browser hashes the files it receives and accepts them only when they match that signature. Visitors do not install anything and do not use a terminal. This works on a laptop, a tablet, or a phone. It is the same browser either way.
2. **The reviewer check.** The `freeze` command reads the site from Sui and Walrus and compares it with a pin file you saved. You run this when you want to inspect a site yourself. Visitors of the site do not run it.

Walrus already stores the current files and binds each path to the bytes. freeze does not replace that. freeze adds a signature from a second key, and a saved pin of the name, the owners, the outbound hosts, and whether the code reads device location.

## What Walrus already guarantees

A Walrus Site is a Sui object plus the files stored on Walrus.

- The site object lists each path and the Walrus id of those bytes. The id is an address for the bytes. The same bytes keep the same id.
- The site object also stores a sha256 of each file. That hash is the fingerprint of the bytes.
- The portal, such as `wal.app`, reads the object and serves whatever it points at now.
- The site owner can replace any file. The name owner can point the SuiNS name at a different site object.

After a replace, the next fetch from the portal returns the new files. Walrus does not keep the previous copy for the visitor, and it does not require a second signature.

```mermaid
flowchart LR
  subgraph walrus [What Walrus records]
    Name[SuiNS name]
    Site[Site object]
    Blob[Blob bytes]
    Name -->|walrus_site_id| Site
    Site -->|path and Walrus id| Blob
  end
  Portal[Portal] -->|reads the object now| Site
  Portal -->|serves those bytes| Visitor[Visitor]
```

## What freeze adds

| | Walrus | freeze browser check | freeze pin |
| --- | --- | --- | --- |
| Binds the current path to the current bytes | Yes | | Yes, by re-reading that binding |
| Stops the site owner from publishing a new file | | | |
| Refuses an unsigned replacement in a browser that already saved a signed copy | | Yes | |
| Remembers the name owner, the site owner, outbound hosts, and location use | | | Yes |
| Needs a terminal | | | Yes |

Re-downloading the blobs and comparing the hash to the site object overlaps what Walrus already records. The signature and the pin are the parts Walrus does not do.

## How the browser check works

At build time, `freeze sign` hashes the built directory and writes `release.json` next to the files. The signature is from an Ed25519 key that is **not** the wallet that publishes the site. The public key is compiled into the service worker, `sw.js`. The private key stays off the site.

The service worker is an ordinary file on the site. The page registers it. The browser keeps that script and runs it on later visits.

On a visit, the worker:

1. Downloads `release.json` from the network, bypassing its own cache.
2. Checks the signature against the public key compiled into that saved worker.
3. Downloads each listed file and computes SHA-256 in the browser.
4. Accepts the set only when every hash matches the signed list.
5. Saves the accepted files and serves them for later visits.

A matching update replaces the saved copy. A failed check leaves the saved copy in place. The page can show: "An update was blocked because it wasn't signed. This is still the last signed version."

```mermaid
sequenceDiagram
  participant Browser
  participant Worker as Saved service worker
  participant Site as Published site
  Browser->>Worker: Open the site
  Worker->>Site: Fetch release.json
  Site-->>Worker: Signed file list
  Worker->>Worker: Check signature against the compiled public key
  loop Each file in the list
    Worker->>Site: Fetch the file
    Site-->>Worker: Bytes
    Worker->>Worker: SHA-256, compare with the signed list
  end
  alt Signature and every hash match
    Worker->>Browser: Save the new copy and show it
  else Check fails and a copy is already saved
    Worker->>Browser: Keep the saved copy and say the update was blocked
  end
```

### Limits of the browser check

- The first open of a signed site trusts the files that loaded. There is no earlier copy to compare.
- A build with no release key is unsigned. The worker does not block updates until a signed copy has been saved.
- The check hashes the file bytes. It does not look at GitHub. It does not compare a hash to a Walrus id. The Walrus id is only the address of those bytes.
- The signature covers the file list. It does not cover the `publicKey` or `signature` fields. The worker still requires `publicKey` in the file to equal the key compiled into the worker.
- Losing the private key means browsers that saved a signed copy reject every later update. Keep the key. It cannot be derived from the public key.
- The browser will install a newly published `sw.js` when that file changes. The saved worker cannot veto that new script. Signing stops the saved worker from switching the other files to an unsigned release. It does not stop the browser from activating a new worker the site hosts.
- A hard refresh asks the browser to skip the saved copy for that load. A normal reload is handled by the worker.

Go Yetis uses this in `web/src/sw.ts`. The build signs `web/out` when `~/.config/go-yetis/release-key.hex` exists. The public key in the repo is `web/release-public.txt`.

## Check a site yourself

This is the reviewer path. You need Node and this repo, because the command ships here. You are comparing the live site with a pin you hold. You are not asking `wal.app` whether the site is genuine.

```mermaid
flowchart TD
  Pin[Pin file you saved]
  Sui[Sui: name, owners, site object]
  Walrus[Walrus: file bytes]
  Verify[freeze verify]
  Pin --> Verify
  Sui --> Verify
  Walrus --> Verify
  Verify --> Ok[Matches the pin]
  Verify --> Fail[Name, owner, file, host, or location changed]
```

### Save a pin

A pin is a JSON file. It records the network, the site object id, the site owner, the name and the name owner when you pass one, each file's path, Walrus id, and sha256, plus a scan of the published JavaScript and HTML.

The scan records:

- whether the code reads device location
- the outbound hosts it calls
- the Sui addresses that appear in it
- the package, registry, and treasury addresses when you require them

`--package`, `--registry`, and `--treasury` must appear in the published files or `pin` refuses to write the file. That is how you lock those ids into the pin.

```bash
pnpm --filter freeze freeze pin <object-id | ws-resources.json> \
  --out freeze-pin.json \
  --network mainnet \
  --name your-name.sui \
  --package 0xPACKAGE \
  --registry 0xREGISTRY \
  --treasury 0xTREASURY
```

`--name` is optional. When you pass it, the name must already point at that site object. Read the host list the command prints, then keep the file. A later commit in a git repo can change the source. The pin is the copy you held.

`ws-resources.json` is builder configuration. It is not one of the published files. Pass it, or the object id, so the command can find the site. A saved pin already names its network. Passing a different `--network` later is an error.

### Compare the live site with the pin

```bash
pnpm --filter freeze freeze verify --pin freeze-pin.json
pnpm --filter freeze freeze verify --pin freeze-pin.json --dir web/out
```

`verify` reads Sui and Walrus directly. It checks:

- the name still points at the pinned object, and the name has not expired
- the site owner and the name owner are unchanged
- every file is still the pinned path, Walrus id, and sha256
- the downloaded bytes hash to that sha256
- the scanned hosts, addresses, and location use still match the pin

If the name now points at a different site object, `verify` reads that object's text files and reports a new host, a new address, or location use that the pin did not have.

`--dir` also hashes a local build. Use it after you have read a source tree and built it. The command fails when the live site is a different bundle from that directory.

`watch` repeats the same check. The default gap is 15 seconds. The minimum is 5.

```bash
pnpm --filter freeze freeze watch --pin freeze-pin.json
pnpm --filter freeze freeze watch --pin freeze-pin.json --interval 30
```

Without a pin, `verify` and `watch` still hash the downloaded bytes and compare them with the site object. That confirms the portal's files match the object. It does not tell you the object is one you previously accepted. Pass a pin for that.

```bash
pnpm --filter freeze freeze verify <object-id | ws-resources.json> --network mainnet
pnpm --filter freeze freeze resources <object-id | ws-resources.json> --network mainnet
```

`resources` prints each path, its Walrus id, and its sha256. It does not write a pin.

`--graphql` and `--aggregator` select the endpoints. The defaults are the public GraphQL and Walrus aggregator for the pin's network. You can point the check at a full node you run.

### Go Yetis example

```bash
pnpm --filter freeze freeze pin web/ws-resources.json \
  --name goyetis.sui \
  --out freeze-pin.json \
  --network mainnet \
  --package 0xPACKAGE \
  --registry 0xREGISTRY \
  --treasury 0xTREASURY

pnpm --filter freeze freeze verify --pin freeze-pin.json
pnpm --filter freeze freeze verify --pin freeze-pin.json --dir web/out
pnpm --filter freeze freeze watch --pin freeze-pin.json
```

## Add the browser check to a site

The site has to be static files you can publish to Walrus, or to any host. freeze does not deploy the site. `site-builder` does. See the Walrus docs for [installing site-builder](https://docs.wal.app/docs/sites/getting-started/installing-the-site-builder) and [publishing](https://docs.wal.app/docs/sites/getting-started/publishing-your-first-site).

```mermaid
flowchart TD
  Key[Release key, 32 bytes, kept offline]
  Build[Built files]
  Sign[freeze sign]
  Release[release.json]
  Worker[Service worker with the public key compiled in]
  Publish[Publish the directory, including sw.js and release.json]
  Key --> Sign
  Build --> Sign
  Sign --> Release
  Worker --> Publish
  Release --> Publish
  Build --> Publish
```

### 1. Create a release key

The key is 32 random bytes, hex-encoded. It is not the deploy wallet. Store it outside the repo. On Go Yetis the path is `~/.config/go-yetis/release-key.hex`, mode `0600`.

The public key is the hex Ed25519 public key for that seed. Commit the public key with the worker. Go Yetis stores it at `web/release-public.txt`.

### 2. Sign the build

`sign` hashes every file in the directory, skips `release.json` and `ws-resources.json`, and writes `release.json` in that directory. Paths are stored without a leading slash. Hashes are lowercase. The list is sorted by path.

```bash
pnpm --filter freeze freeze sign <built-directory> \
  --key <release-key.hex> \
  --public <release-public.txt>
```

The signed payload is the UTF-8 JSON of exactly this object. The signature does not cover `publicKey` or `signature`.

```json
{
  "version": 1,
  "files": [
    { "path": "index.html", "sha256": "..." }
  ]
}
```

`release.json` as published also includes `publicKey` and `signature`, both lowercase hex:

```json
{
  "version": 1,
  "publicKey": "<64 hex chars>",
  "files": [{ "path": "index.html", "sha256": "<64 hex chars>" }],
  "signature": "<128 hex chars>"
}
```

The signature is Ed25519 over that payload, using `@noble/curves`. The implementation in this repo is `packages/freeze/src/release-core.ts`. A worker in another language has to produce the same JSON: `version` then `files`, files sorted by `path`, no extra whitespace, hashes lowercase, leading slashes stripped. `JSON.stringify` of that object is the byte string.

### 3. Publish a service worker that enforces the list

The worker has to be one of the site's files, usually `/sw.js`, and the page has to register it. The public key is a constant in the worker, not a value read from the network.

The worker should:

- fetch `release.json` with `cache: "no-store"`
- verify the signature and require `publicKey` to equal the compiled key
- fetch each file, hash it with SHA-256, and require the digest to equal the list
- on success, replace the saved copy
- on failure, when a copy is already saved, keep that copy and tell the page the update was blocked
- on a navigation, run that check before responding, so a normal reload can show a signed update
- leave an unsigned site alone until the first signed copy has been saved, so a host without the key still loads

Go Yetis does this in `web/src/sw.ts`. The page registers `/sw.js` from `web/src/main.tsx` in production builds. The banner is in `web/src/components/Game.tsx`.

Publish `sw.js` and `release.json` with the rest of the build. Point `site-builder` at the build directory, not the repository root. Keep the site object id in `ws-resources.json` so the next deploy updates the same object.

Sign again with the same key for every honest update, then publish. Browsers that saved the earlier signed copy accept that update.

## Command reference

```text
freeze sign <directory> --key <release-key.hex> --public <release-public.txt>
freeze resources <object-id | ws-resources.json> [--network testnet|mainnet]
freeze pin <object-id | ws-resources.json> --out <file> [--name name.sui]
         [--package 0x] [--registry 0x] [--treasury 0x] [--network mainnet]
freeze verify --pin <file> [--dir <build>]
freeze watch --pin <file> [--interval 15]
freeze verify <object-id | ws-resources.json> [--dir <build>] [--network testnet|mainnet]
freeze watch <object-id | ws-resources.json> [--dir <build>] [--interval 15] [--network testnet|mainnet]
```

`--graphql` and `--aggregator` override the endpoints on any command that reads the chain.

From this repo:

```bash
pnpm --filter freeze freeze <command> ...
```
