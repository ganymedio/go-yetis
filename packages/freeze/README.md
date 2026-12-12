# freeze

Freeze is the record of a Go Yetis site that is hosted on Walrus. The site files are the blobs. A portal serves them by reading a Sui site object, which maps each path to the Walrus id of that file.

Walrus Sites stores the files with quilts. The deploy prints a quilt patch id for each path. The same bytes keep the same id. Editing any file uploads the quilt again, deletes the old ids, and writes new ones. The site object id stays. The ids that move are the quilt patch ids.

The check is those ids. Read the site object and compare its resource ids with the ids from the deploy you trust. If they still match, the code being served is that upload. If a later deploy replaced them, they do not match.

`site-builder` is the tool that uploads the site and writes the site object. Install and config are in the Walrus docs: <https://docs.wal.app/docs/sites/getting-started/installing-the-site-builder>. Publishing is <https://docs.wal.app/docs/sites/getting-started/publishing-your-first-site>.

```bash
site-builder --context=testnet deploy --epochs 5 web/out
```

Point it at the static build, never the repository root. The command saves the site object id into `ws-resources.json`. That file is configuration for the builder. It is not one of the blobs.

A testnet site has no public portal. Browse it through a portal you run. A mainnet site is browsed at `https://wal.app` after the site object has a SuiNS name. Testnet epochs are one day. The deploy spends WAL for the epochs you set.

This package's `freeze` command does not deploy that site. `hash`, `publish`, and `verify` store a file list and compare it with an ordinary web server. Leave them until the site itself is the blobs.
