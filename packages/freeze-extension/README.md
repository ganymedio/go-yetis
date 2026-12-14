# freeze extension

The freeze extension is an application of the [`freeze` protocol](../freeze/README.md).

`freeze` defines the records and the comparison rules. This extension stores one of those records on the user's machine and runs the comparison when they open a site. The site's files are not the check. Publishing a new `sw.js`, or any other file, does not replace the record saved here.

## Contents

- [What it checks](#what-it-checks)
- [What it does not check](#what-it-does-not-check)
- [Install](#install)
- [Add a pin](#add-a-pin)
- [Add a publisher key](#add-a-publisher-key)
- [What you see](#what-you-see)
- [Go Yetis](#go-yetis)
- [Build](#build)
- [Files](#files)

## What it checks

Each saved watch has a page host, such as `goyetis.wal.app`. When a tab finishes loading that host, the extension runs the watch.

**Pin.** The record is a pin file produced by `freeze pin`. The extension reads the site object and the SuiNS name from Sui. It uses `compareToPin` and `compareAuthority` from `packages/freeze`. The check fails when any of these differ from the pin:

- the site owner
- the name's owner, expiry, or `walrus_site_id`
- a path's blob id, including the quilt-patch suffix
- a path's `contentHash`
- a path added or removed

A new publish stores changed files in a new blob, so the path's blob id changes and this check fails. That includes a publish signed with the same publisher key.

**Publisher key.** The record is the 64-character hex public key. The extension downloads `https://<host>/release.json` and every file named in it. It runs `verifyRelease` from `packages/freeze` with the saved key, then computes SHA-256 of each downloaded file and compares it with the signed list. A file list signed by that key passes. A file list signed by any other key fails. A file whose bytes do not match the signed SHA-256 fails.

The extension asks for permission to read that host when you save a publisher key. A pin watch only reads the public Sui GraphQL endpoint.

## What it does not check

- It does not decide that code is malicious. It reports whether the live site still matches the saved record.
- It does not alert anyone who has not installed the extension.
- It checks when a matching tab finishes loading, and when you choose **Check this tab**. It does not poll the site in the background.
- A pin watch compares the ids and hashes on the site object. It does not download every file from Walrus. `freeze verify` does that extra download.
- A publisher-key watch accepts a new blob id when the new list is signed by the saved key. The pin watch does not.
- The first copy of the extension you install is the copy you are trusting. After that, the site cannot swap it.

## Install

Build the extension, then load the `dist` directory.

```bash
pnpm --filter freeze-extension build
```

In Chrome, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and select `packages/freeze-extension/dist`.

The toolbar icon is `freeze`. **Watches** opens the page where you add a record.

## Add a pin

From the repository root, write a pin of the site you want to watch:

```bash
pnpm --filter freeze freeze pin web/ws-resources.json \
  --name goyetis.sui \
  --out freeze-pin.json \
  --network mainnet
```

In the extension, under **Add a pin**, choose `freeze-pin.json`. The page host fills in as `goyetis.wal.app` when the pin has a SuiNS name. Change the host if the site is served somewhere else. Save.

Keep the pin file. The extension stores its own copy of the JSON. Replacing `freeze-pin.json` on disk does not change the extension until you save the file again.

## Add a publisher key

Under **Add a publisher key**, enter the page host and the public key. For Go Yetis the key is the hex in `web/release-public.txt`:

```text
d05b9cbe765e5c7372eff1dcc63cd6692e148e35eff1a0c45a6d5c090a6f1aa2
```

Chrome asks permission to read that host. The extension needs it to fetch `release.json` and the files the signature covers. Allow it, then save.

## What you see

The toolbar badge is on the tab:

| Badge | Meaning |
| --- | --- |
| `ok` | Every watch for this host matched its record |
| `!` | A watch does not match. The extension also posts a notification the first time that watch enters this state |
| `?` | Sui or the site could not be read. This is not a report that the files changed |

The popup lists each watch and the latest summary. **Check this tab** runs the watches for the current page again.

A pin mismatch summary names the path and the difference, for example a blob id replaced since the pin was saved. A key mismatch says the release is not signed by the saved key, or names the file whose SHA-256 does not match.

## Go Yetis

`goyetis.sui` is served at `https://goyetis.wal.app`. The site object id is in `web/ws-resources.json`.

Use a pin when you want an alert for any new blob id. Use the publisher key when a later publish should pass only if it was signed with the Go Yetis release key. You can save both. They are separate watches for the same host.

The service worker in `web/src/sw.ts` is a different application of the same protocol. Its public key is inside a file the site can replace. This extension's copy of the key is not.

## Build

```bash
pnpm --filter freeze-extension test
pnpm --filter freeze-extension build
```

`test` checks the pin comparison and the publisher-key comparison. `build` writes `packages/freeze-extension/dist`. Load that directory to pick up a new build. `dist` is not committed.

## Files

| File | Role |
| --- | --- |
| `src/check-site.ts` | Calls the protocol: pin comparison, or `verifyRelease` plus SHA-256 |
| `src/background.ts` | Runs a watch when a matching tab finishes loading, then sets the badge and notification |
| `src/options.ts` | Saves a pin or a publisher key |
| `src/popup.ts` | Shows the latest result |
| `public/manifest.json` | Chrome extension manifest |
| `packages/freeze` | The protocol this application calls |
