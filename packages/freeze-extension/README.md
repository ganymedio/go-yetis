# freeze extension

The freeze extension is an application of the [`freeze` protocol](../freeze/README.md).

`freeze` is the protocol. This extension is an application of it. The publisher public key for Go Yetis is already in the extension, so opening that site runs the check. There is no pin file to create and no file to upload.

## Contents

- [What it checks](#what-it-checks)
- [Install](#install)
- [What you see](#what-you-see)
- [Build](#build)

## What it checks

The extension downloads `https://goyetis.wal.app/release.json` and every file named in it. It checks that the publisher signature matches the public key built into the extension, then checks the SHA-256 of each downloaded file against that signed list.

A new file list signed by that same publisher passes. A file list signed by any other key fails. A file whose bytes do not match the signed list fails.

The public key is the hex in `web/release-public.txt`. The private key stays off the site and out of the extension.

The site cannot replace this check by publishing a new `sw.js`. The key used here is the copy inside the extension.

## Install

```bash
pnpm --filter freeze-extension build
```

In Chrome, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and select `packages/freeze-extension/dist`.

If this extension was already loaded, choose **Reload** on that card. Then open `https://goyetis.wal.app`.

## What you see

The badge is on the site tab:

| Badge | Meaning |
| --- | --- |
| `ok` | The files match the signed list |
| `!` | The files do not match. A notification is posted the first time the check enters this state |
| `?` | The site could not be read. This is not a report that the files changed |

The popup shows the result, then the publisher key stored in the extension, the key and signature on the signed list, and each file's SHA-256. Each file row links to that quilt on Walruscan and to the patch the site object names for that file. The site object links to Suiscan. **Check this tab** runs the check again. The button stays disabled until the check finishes, and the status line reads “Checked 12 out of 35 files.” as each file is hashed.

## Build

```bash
pnpm --filter freeze-extension test
pnpm --filter freeze-extension build
```

`dist` is not committed. Load that directory to pick up a new build.

A pin file, from `freeze pin` in [`packages/freeze`](../freeze/README.md), is a separate record. It compares blob ids. This extension does not ask for one.
