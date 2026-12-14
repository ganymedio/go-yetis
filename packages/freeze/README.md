# freeze

A phone does not look at GitHub, and it does not compare a hash to a Walrus id.

`freeze sign` writes `release.json` next to the built site. That file lists every file and the sha256 of its bytes, and a signature over that list. The signing key is not the wallet that publishes the site. The private key stays at `~/.config/go-yetis/release-key.hex`. The public key is `web/release-public.txt`, and the service worker is built with that key inside it.

The copy of the game already on the phone hashes the files it receives and checks the signature with that key. A matching update replaces the saved copy. An update that does not match is ignored, the previous copy keeps running, and the page says the update was blocked. The first open is the copy that gets saved. A later honest update is signed with the same key, so the phone accepts it. Losing the private key means those phones will reject every future update.

The check runs in the service worker saved with that copy. The browser installs a new service worker when the site publishes a different `sw.js`. Signing stops the saved worker from switching the game files to an unsigned release. It does not stop the browser from activating a new worker file the site hosts.

`verify` and `watch` are the separate check you run yourself. They read the SuiNS name, the site object, and the Walrus bytes. The site object stores the sha256 of each file and the Walrus id of those bytes. The command hashes the downloaded bytes and compares them to the object. Pass a pin, or `--dir`, to compare a build as well. They do not ask wal.app whether the site is genuine. They use GitHub only when you build this repo and pass that directory.

The pin lists every host the published JavaScript and HTML call. A swapped script that adds a host, a retargeted name, or a new owner fails `verify`. The pin is the copy you hold. A later commit can change the copy in the repo. Verify against the file you saved.

```bash
pnpm --filter freeze freeze sign web/out --key ~/.config/go-yetis/release-key.hex --public web/release-public.txt
pnpm --filter freeze freeze pin web/ws-resources.json --name goyetis.sui --out freeze-pin.json --network mainnet --package 0xPACKAGE --registry 0xREGISTRY --treasury 0xTREASURY
pnpm --filter freeze freeze verify --pin freeze-pin.json
pnpm --filter freeze freeze watch --pin freeze-pin.json
pnpm --filter freeze freeze verify --pin freeze-pin.json --dir web/out
```

`sign` hashes the built directory, skips `release.json` and `ws-resources.json`, and writes `release.json`. The web build runs this when the release key is on the machine. A build without that key is unsigned, and the phone does not enforce a signature until a signed copy has been saved.

`pin` reads the site object and the published files. It records each path, its Walrus id, and the sha256 of the bytes. It records the site owner, the key that can replace files, and the name owner, the key that can point the SuiNS name at a different site. It records whether the code reads device location, the outbound hosts, and the Sui addresses in the code. `--package`, `--registry`, and `--treasury` have to appear in those files or the pin is refused.

`verify` resolves the name on Sui. The name has to point at the pinned object. It checks both owner keys, downloads every blob, and hashes the bytes. It scans the bytes again for hosts, addresses, and location use. If the name points at a different object, it reads that object's scripts and reports a new host, a new address, or location use that the pin did not have. `--dir` also checks a build on disk, which is how you tie the pin to source you have read: build that source, and the command fails if the live site is a different bundle.

`watch` repeats the read. It prints when the name, either owner, or a file moves, then checks the new bytes. An expired name fails, because someone else can register it and point it at other code.

`--graphql` and `--aggregator` select the endpoints. The defaults are the public GraphQL and Walrus aggregator for the pin's network. The pin does not trust a single portal, and you can point the check at a full node you run.

`resources` prints the live paths and ids without a pin. `ws-resources.json` is the builder config, so it is not one of the published files. Pass it, or the object id, as the target. `--network mainnet` selects mainnet when you are creating a pin. A saved pin already names its network.

Walrus Sites stores the files in a quilt. The site object keeps the quilt blob id and a header, `x-wal-quilt-patch-internal-id`. Those two values are the quilt patch id. The same bytes keep the same content hash. A new deploy writes new ids. The site object id stays, unless the name is pointed at a new object. Freeze watches both.

`site-builder` is what uploads the site. Install and config are in the Walrus docs: <https://docs.wal.app/docs/sites/getting-started/installing-the-site-builder>. Publishing is <https://docs.wal.app/docs/sites/getting-started/publishing-your-first-site>.

```bash
site-builder --context=mainnet deploy --epochs 5 web/out
```

Point it at the static build, never the repository root. Link the SuiNS name at the site object, then make the pin. A testnet site has no public portal. A mainnet site is browsed at `https://goyetis.wal.app` after the name points at the object.
