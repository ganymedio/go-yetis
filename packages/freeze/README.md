# freeze

`freeze` records the exact files in a website directory and stores that record on Walrus. Walrus gives back a blob id. The same files always produce the same record. A changed file produces a different one.

Check a live site against a blob id you already trust:

```bash
pnpm --filter freeze freeze hash ./out
pnpm --filter freeze freeze publish ./out --epochs 5
pnpm --filter freeze freeze verify https://example.com <blob-id>
```

`hash` only prints a fingerprint on this machine. `publish` stores the file list and the fingerprint of each file on Walrus. `verify` downloads that record, then downloads each file from the site and compares them.

The blob id has to come from somewhere other than the website you are checking. A changed site can publish a new record and show you that new id. Keep the id in a place you already trust, such as a Sui object or a release note.

Walrus keeps the record for the number of epochs you pay for. On testnet, a short store expires. This checks the files a browser can download. It does not see server code that never leaves the host.
