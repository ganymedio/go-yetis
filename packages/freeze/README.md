# `freeze`

`freeze` is a protocol. It defines two records of a Walrus site's files, and the rules for comparing the live site with one of those records. This package is the protocol and its command-line application. A service worker published with a site, and the browser extension in [`packages/freeze-extension`](../freeze-extension/README.md), are other applications. They use the same records and the same rules. The extension keeps its record on the user's machine, so a new publish of the site does not replace the check.

`freeze` tells you when the files on a published website have been replaced.

The owner of a Walrus site can publish a new set of files at any time. The portal, such as `wal.app`, then serves that new set. `freeze` compares the live site with an earlier record of the files. There are two ways to make that record:

- **A signature from the publisher.** The person who publishes the site holds a private key and does not upload that key with the site. When they build the site, they use the key to sign the list of files. The browser saves those files. If a later publish was not signed with that same private key, the browser keeps showing the saved files.
- **A pin file you save.** A pin file is a snapshot of the site. You create it by running `freeze pin`. The file records who owns the site and the hash of each file at that moment. Later, `freeze verify` reads the live site and reports anything that no longer matches the snapshot.

## Contents

- [The two records](#the-two-records)
  - [The publisher's signature](#the-publishers-signature)
  - [The pin file](#the-pin-file)
- [What Walrus records](#what-walrus-records)
- [What `freeze` adds](#what-freeze-adds)
- [How the service worker application works](#how-the-service-worker-application-works)
  - [Limits of the service worker](#limits-of-the-service-worker)
  - [Where Go Yetis implements it](#where-go-yetis-implements-it)
- [Check a published site with a pin file](#check-a-published-site-with-a-pin-file)
  - [Write a pin](#write-a-pin)
  - [Compare the live site with the pin](#compare-the-live-site-with-the-pin)
  - [Go Yetis example](#go-yetis-example)
- [Applications](#applications)
- [Developers: Add `freeze` browser checks to a site](#developers-add-freeze-browser-checks-to-a-site)
  - [1. Create a release key](#1-create-a-release-key)
  - [2. Sign the build](#2-sign-the-build)
  - [3. Publish a service worker that enforces the list](#3-publish-a-service-worker-that-enforces-the-list)
- [Command reference](#command-reference)

## The two records

`freeze` remembers a deployed set of files in one of two records. Each record is how a later check decides whether the deployed code changed.

### The publisher's signature

The record is an Ed25519 public key, stored as text inside the service worker script.

The site's build copies that text into the script. In Go Yetis, `web/src/sw.ts` imports `web/release-public.txt` as raw text:

```ts
import publicKeyFile from "../release-public.txt?raw";
const PUBLIC_KEY = publicKeyFile.trim().toLowerCase();
```

The production build writes that string into `/sw.js`. The published worker file contains the key. The worker does not fetch the key on later visits.

The page registers `/sw.js`. The browser downloads that file and installs it for the site's origin (the scheme, host, and port). On later visits the key used for the check is the string in that installed script. This runs in the visitor's browser, on a laptop, a tablet, or a phone. The visitor is not asked to approve the key or the files.

`verifyRelease` in `packages/freeze/src/release-core.ts` returns true when all of these hold:

- `version` is `1`
- `publicKey` in `release.json` equals the public key string in the installed `sw.js`
- `signature` is a valid Ed25519 signature over the UTF-8 bytes of `JSON.stringify({ version: 1, files })`

`files` is sorted by `path`. Each `path` has no leading slash. Each `sha256` is lowercase hex. The signed bytes contain only `version` and `files`. `publicKey` and `signature` are fields in `release.json` and are outside those signed bytes.

The worker then fetches every path in `files` from its own origin and computes SHA-256 in the browser. It stores the files in [Cache Storage](https://developer.mozilla.org/en-US/docs/Web/API/CacheStorage) when every digest equals the listed `sha256`. A later `release.json` that passes the same check replaces those stored files, including when the file bytes changed. A `release.json` that fails the check leaves the stored files in place, and the worker serves the stored files. The new bytes are compared with the signed list. They are not compared with the previously stored bytes.

### The pin file

`freeze pin` writes one JSON file, version `1`. `freeze verify --pin` reads Sui and Walrus and compares the live site with that file. This is a Node command. Visitors of the site do not run it. The file has these fields:

| Field | Source |
| --- | --- |
| `network` | `testnet` or `mainnet`, from `--network` |
| `objectId` | The site object id passed on the command line |
| `owner` | The owner of that site object, read from Sui |
| `name`, `nameOwner`, `walrusSiteId`, `nameExpiresAt` | The SuiNS name, when `--name` is passed |
| `resources[]` | Each path, its Walrus id (`quiltPatchId`, or `blobId` when there is no quilt patch), and the site object's `contentHash` |
| `code.readsLocation` | True when a published text file matches `geolocation`, `getCurrentPosition`, or `watchPosition` |
| `code.hosts` | Hostnames parsed from `http:`, `https:`, `ws:`, and `wss:` URLs in the downloaded files |
| `code.addresses` | `0x` plus 64 hex characters, found in published text files |
| `code.packageId`, `code.registryId`, `code.treasury` | The ids passed with `--package`, `--registry`, and `--treasury` |

`freeze verify --pin` fails when the live values differ from those fields. A `verify` run without `--pin` still compares downloaded bytes with the site object's `contentHash`. That run has no pin file, so it has no earlier object id, owner, or name to compare.

## What Walrus records

A Walrus Site is a Sui object plus blobs stored on Walrus.

- The site object lists each path, the Walrus id of the blob, and a SHA-256 `contentHash` of the file bytes.
- The same bytes keep the same Walrus id. The id is the identifier the portal uses to fetch the blob. The `contentHash` is a separate SHA-256 stored on the site object.
- A portal such as `wal.app` reads the site object and serves the blobs it references at the time of the request.
- The site owner can replace any resource on that object. The SuiNS name owner can set `walrus_site_id` to a different site object.

After a replace, the next fetch from the portal returns the new blob for that path. The previous blob stays readable by its Walrus id until the epochs it was stored for end. The portal serves the new blob at the site path. Replacing a resource takes the site owner's signature. A second key is not part of that Walrus write.

```mermaid
flowchart LR
  subgraph walrus [What Walrus records]
    Name[SuiNS name]
    Site[Site object]
    Blob[Blob bytes]
    Name -->|walrus_site_id| Site
    Site -->|path, Walrus id, contentHash| Blob
  end
  Portal[Portal] -->|reads the object at request time| Site
  Portal -->|serves those bytes| Visitor[Visitor]
```

## What `freeze` adds

| | Walrus | Service worker | Pin check |
| --- | --- | --- | --- |
| Binds the current path to the current Walrus id and `contentHash` | Yes | No | Reads that binding from Sui |
| Replaces the browser's stored files only when `release.json` verifies under the public key string in the installed `sw.js` | No | Yes | No |
| Keeps the previous file set in the browser when a later `release.json` fails verification | No | Yes, after one successful store | No |
| Records the site owner, the name owner, hostnames, addresses, and the location-text scan | No | No | Yes |
| Where it runs | Portal and chain | The visitor's browser | A Node command |

`freeze verify` without a pin downloads each blob from the Walrus aggregator and checks that `sha256(bytes)` equals the site object's `contentHash`. The site object already stores that digest. The comparison detects an aggregator response that does not match the object. A replacement of the object carries the new object's own digest, so this comparison still succeeds after the owner publishes new files. The service worker's signature check, and the pin file, are the records of an earlier deployed set.

## How the service worker application works

At build time, `freeze sign` hashes the built directory and writes `release.json` in that directory. The signature is Ed25519 over the payload above. The signing seed is a 32-byte key stored off the site. The build copies the matching public key into `sw.js` as a string, as described in [The publisher's signature](#the-publishers-signature). Go Yetis keeps that seed separate from the Sui keypair that pays for publish. The worker checks `release.json` against the public key string in the installed `sw.js`. Which Sui address paid for the Walrus publish is outside that check.

The page registers the service worker. The browser stores that script for the origin and runs it on later visits to the origin.

On a visit, the worker in `web/src/sw.ts` does this:

1. `GET /release.json` with `cache: "no-store"`.
2. If the response body is byte-for-byte equal to the `release.json` already in Cache Storage, it returns and leaves the other cache entries as they are.
3. It parses the JSON and runs `verifyRelease` against the public key string in the installed `sw.js`.
4. It fetches each listed path with `cache: "no-store"`, computes SHA-256, and requires the digest to equal that file's `sha256`.
5. On success, it deletes the cache entries, stores the new bodies, and also stores `index.html` at `/`. It posts `{ type: "ok" }` to open clients.
6. On a failed verification, a missing file, or a digest mismatch, it leaves Cache Storage unchanged. If `/` is already in the cache, it posts `{ type: "blocked" }`. The Go Yetis page then shows: "An update was blocked because it wasn't signed. This is still the last signed version."
7. If the fetch throws, the worker leaves Cache Storage unchanged and posts no message.

A navigation waits for this check before the worker responds from Cache Storage. Other same-origin `GET` requests are served from the cache when an entry exists, and from the network when it does not.

```mermaid
sequenceDiagram
  participant Browser
  participant Worker as Service worker
  participant Site as Site origin
  Browser->>Worker: Navigate to the origin
  Worker->>Site: GET /release.json, cache no-store
  Site-->>Worker: release.json bytes
  Worker->>Worker: verifyRelease against the public key string in sw.js
  loop Each path in files
    Worker->>Site: GET the path, cache no-store
    Site-->>Worker: Bytes
    Worker->>Worker: SHA-256 equals the listed sha256
  end
  alt Signature and every digest match
    Worker->>Browser: Replace the Cache Storage entry and respond with it
  else Verification fails and / is already cached
    Worker->>Browser: Respond with the existing Cache Storage entry and post blocked
  end
```

### Limits of the service worker

- The first successful verification stores the bytes returned for that request. Cache Storage has no earlier entry for this origin's signed set.
- Until `/` is in the cache, a failed check does not block the page. The worker's fetch handler falls through to the network. An unsigned build, or a build whose `release.json` does not verify, stays in that state.
- The worker hashes the response bytes. It does not read a git commit, a GitHub release, or a Walrus id. The Walrus id is the blob identifier on the site object. The browser comparison uses the SHA-256 in `release.json`.
- Browsers that already stored a signed set reject later updates whose `release.json` does not verify under the public key in the installed worker. A lost 32-byte seed cannot be derived from that public key, and those browsers will keep the stored set.
- The browser updates `sw.js` by its own service-worker update check. `navigator.serviceWorker.register("/sw.js")` uses the default `updateViaCache` of `"imports"`. When the script bytes at `/sw.js` change, the browser can install the new script. The previously installed worker has no API to reject that script. The public key lives inside the script, so a new `sw.js` can contain a different public key. The signature check covers the other files the worker stores. It does not cover a replacement of `sw.js` itself.
- A reload that bypasses the service worker does not call the worker's fetch handler for that navigation. Chrome does this on Shift+Reload. That load is the portal's current response. Cache Storage is unused for that navigation.

### Where Go Yetis implements it

| Piece | Path |
| --- | --- |
| Service worker | `web/src/sw.ts` |
| Cache name | `go-yetis-signed` |
| Registration | `web/src/main.tsx`, production builds only |
| Blocked-update banner | `web/src/components/Game.tsx` |
| Compiled public key | `web/release-public.txt` |
| Signing seed, mode `0600`, not in git | `~/.config/go-yetis/release-key.hex` |

The production build runs `freeze sign` on `web/out` when that seed file exists. The public key string written into the built worker is the trimmed contents of `web/release-public.txt`.

## Check a published site with a pin file

This section is for someone running the `freeze` command. The command reads Sui through GraphQL and downloads blobs from the Walrus aggregator. It does not use the portal's HTTP response as the bytes under test.

```mermaid
flowchart TD
  Pin[Pin file written by freeze pin]
  Sui[Sui: name, owners, site object]
  Walrus[Walrus aggregator: blob bytes]
  Verify[freeze verify]
  Pin --> Verify
  Sui --> Verify
  Walrus --> Verify
  Verify --> Ok[Live fields equal the pin]
  Verify --> Fail[A compared field differs from the pin]
```

Install dependencies from this repo, then run the command with `pnpm --filter freeze freeze ...`.

### Write a pin

```bash
pnpm --filter freeze freeze pin <object-id | ws-resources.json> \
  --out freeze-pin.json \
  --network mainnet \
  --name your-name.sui \
  --package 0xPACKAGE \
  --registry 0xREGISTRY \
  --treasury 0xTREASURY
```

`--name` is optional. When it is set, the name must already resolve on that network and its `walrus_site_id` must equal the site object id. Otherwise `pin` exits before writing the file.

`--package`, `--registry`, and `--treasury` are optional. Each id that is passed must occur in the published text as `0x` plus 64 hex characters. Otherwise `pin` exits before writing the file.

`ws-resources.json` is site-builder configuration. It is not a published site resource. Pass that file, or the object id, so `pin` can read `object_id`. A pin file already contains `network`. A later command that passes a different `--network` exits with an error.

The command prints the site owner, the name owner when a name was passed, and the hostname list from the scan. The pin file is the baseline. A later commit in the source repository does not update that file.

### Compare the live site with the pin

```bash
pnpm --filter freeze freeze verify --pin freeze-pin.json
pnpm --filter freeze freeze verify --pin freeze-pin.json --dir web/out
```

With `--pin`, `verify` checks all of the following. Any difference is a failure.

- The site object owner equals `owner`.
- When `name` is set: the name is registered, `nameOwner` is unchanged, the live expiration is still in the future, and `walrus_site_id` still equals `objectId`. A renewal that changes the expiration timestamp still passes, as long as the live expiration is after the time of the check. The check reads the live expiration. It does not require that timestamp to equal the pin's `nameExpiresAt`.
- The live resource list has the same paths as `resources`. Each path still has the pinned Walrus id and `contentHash`.
- The bytes downloaded from the aggregator hash to that `contentHash`.
- The new scan matches `code.readsLocation`, `code.hosts`, and `code.addresses` in both directions: an added hostname, address, or location match fails, and a removed one fails too.
- When the pin stores a package, registry, or treasury id, that id is still present in the scanned addresses.

When `walrus_site_id` now points at a different site object, `verify` also downloads up to 40 text files from that object. It reports a location match, a hostname, or an address that the pin's `code` does not contain. It does not report removals on that other object.

`--dir` hashes a local directory with `buildManifest`. That walk skips `node_modules`, `.git`, `.next`, `.DS_Store`, and `ws-resources.json`. It compares each digest with the live site object's `contentHash`. A path present on only one side fails the check. `release.json` stays in this comparison when the file is in the directory. `freeze sign` removes `release.json` from the signed file list, then writes the file.

`watch` repeats the same check. The default interval is 15 seconds. The minimum is 5.

```bash
pnpm --filter freeze freeze watch --pin freeze-pin.json
pnpm --filter freeze freeze watch --pin freeze-pin.json --interval 30
```

Without `--pin`, `verify` hashes the downloaded bytes, compares each digest with the site object's `contentHash`, and prints each path, Walrus id, and `contentHash`. That run has no stored owner, name, or resource list. `watch` without `--pin` uses the same byte check. Between polls it prints resource-list changes and site-owner changes. It prints name changes when `--name` is set.

```bash
pnpm --filter freeze freeze verify <object-id | ws-resources.json> --network mainnet
pnpm --filter freeze freeze resources <object-id | ws-resources.json> --network mainnet
```

`resources` prints each path, its Walrus id, and its `contentHash`. It does not write a pin and does not download the blobs.

`--graphql` and `--aggregator` set the endpoints. The defaults are the public GraphQL and Walrus aggregator for the pin's network, or for `--network` when there is no pin. Pass these when the check should use a full node or aggregator you run.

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

Replace `0xPACKAGE`, `0xREGISTRY`, and `0xTREASURY` with the addresses that must appear in the published text. The current public ids are in `web/.env.production`.

## Applications

The protocol is the pin file, the publisher signature, and the comparison rules in this package. An application is a program that stores one of those records and runs the comparison.

| Application | Where the record is stored | Where it runs |
| --- | --- | --- |
| `freeze pin` and `freeze verify` | A pin file on disk | The `freeze` command in this package |
| Service worker | The publisher's public key, copied into `sw.js` | The visitor's browser, from a script the site published |
| Browser extension | A pin file or a publisher public key saved in the extension | The visitor's browser, from a program the site did not publish |

The service worker is one of the site's files. The browser installs a new `sw.js` when that file changes. The extension is installed separately. Publishing a new `sw.js` does not change the extension's record.

Install and use the extension from [`packages/freeze-extension/README.md`](../freeze-extension/README.md).

## Developers: Add `freeze` browser checks to a site

This section is the service worker application. It is for someone publishing a site and adding that check to it. The extension in `packages/freeze-extension` is a separate application and is not published with the site. The site is a directory of static files. `freeze` does not deploy that directory. Walrus `site-builder` does. See the Walrus docs for [installing site-builder](https://docs.wal.app/docs/sites/getting-started/installing-the-site-builder) and [publishing](https://docs.wal.app/docs/sites/getting-started/publishing-your-first-site).

```mermaid
flowchart TD
  Key[32-byte Ed25519 seed, stored off the site]
  Build[Built files]
  Sign[freeze sign]
  Release[release.json]
  Worker[sw.js containing the public key string]
  Publish[Publish the directory, including sw.js and release.json]
  Key --> Sign
  Build --> Sign
  Sign --> Release
  Worker --> Publish
  Release --> Publish
  Build --> Publish
```

### 1. Create a release key

The seed is 32 random bytes, hex-encoded, in a file outside the repository. On Go Yetis the path is `~/.config/go-yetis/release-key.hex` with mode `0600`.

The public key is `ed25519.getPublicKey(seed)`, hex-encoded. Commit that public key next to the worker source. Go Yetis stores it at `web/release-public.txt`. `freeze sign` derives the public key from the seed and exits if it differs from the trimmed, lowercased `--public` file.

Use a seed that is different from the Sui keypair that publishes the site. The worker uses the public key string that the build copied into `sw.js`.

### 2. Sign the build

`sign` walks the directory, skips `node_modules`, `.git`, `.next`, `.DS_Store`, and `ws-resources.json`, drops `release.json` from the list, and writes `release.json` in that directory. Paths are stored without a leading slash. Hashes are lowercase. The list is sorted by path.

```bash
pnpm --filter freeze freeze sign <built-directory> \
  --key <release-key.hex> \
  --public <release-public.txt>
```

The signed payload is the UTF-8 JSON of exactly this object, with no extra whitespace:

```json
{
  "version": 1,
  "files": [
    { "path": "index.html", "sha256": "..." }
  ]
}
```

`release.json` as published is pretty-printed and also includes `publicKey` and `signature`, both lowercase hex:

```json
{
  "version": 1,
  "publicKey": "<64 hex chars>",
  "files": [{ "path": "index.html", "sha256": "<64 hex chars>" }],
  "signature": "<128 hex chars>"
}
```

The signature is Ed25519 over the compact payload, using `@noble/curves`. The implementation is `packages/freeze/src/release-core.ts`. A worker in another language has to verify the same bytes: `JSON.stringify` of `{ version: 1, files }` after stripping leading slashes, lowercasing hashes, and sorting by `path`.

### 3. Publish a service worker that enforces the list

The worker is one of the site's files. Go Yetis publishes it at `/sw.js`. The page registers that URL. The public key is a constant in the worker script. The worker does not read the expected public key from the network.

The worker should:

- fetch `release.json` with `cache: "no-store"`
- run the `verifyRelease` checks, including `publicKey` equal to the public key string in `sw.js`
- fetch each file, hash it with SHA-256, and require the digest to equal the list
- on success, replace the Cache Storage entry
- on failure, when `/` is already stored, keep that entry and tell the page the update was blocked
- on a navigation, finish that check before responding, so a normal reload can show a newly verified set
- when `/` is not stored yet, serve the network response, so a site with no signed `release.json` still loads

Go Yetis does this in `web/src/sw.ts`. The page registers `/sw.js` from `web/src/main.tsx` in production builds. The banner is in `web/src/components/Game.tsx`.

Publish `sw.js` and `release.json` with the rest of the build. Point `site-builder` at the build directory. Keep the site object id in `ws-resources.json` so the next deploy updates the same object.

Each update that should replace an existing Cache Storage entry must be signed with the same seed, then published. The worker replaces the entry when `verifyRelease` returns true for the public key string in the installed `sw.js` and every file digest matches.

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
