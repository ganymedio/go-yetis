# exifaway

The game asks Sui to scan a photo before uploading it. `assert_clean_committed` recomputes `sui::hash::blake2b256` and rejects an EXIF segment. If that dry-run fails, Walrus is not called and the mint is not sent. The mint transaction repeats the same scan, and a failure aborts before a photo object exists.

`exifaway` also repeats that check for a photo that was already minted. Anyone can run it. It does not send a transaction and does not cost gas.

The photo object on Sui stores `sui::hash::blake2b256` of the JPEG. Walrus stores the bytes under the blob id on that object. `exifaway` reads the object, downloads those bytes, recomputes the hash, and asks a Sui fullnode to dry-run the Move functions in the published package:

- `assert_clean_committed` hashes the whole file with `sui::hash::blake2b256` and scans the markers, when the file fits in a dry-run.
- `assert_no_app1` scans the header when the file is larger than a dry-run can carry. The hash of the whole file is still checked against the object.

A dry-run is `sui_devInspectTransactionBlock`. Sui executes the published code and discards the result. The proximity proof is a different check. It hides the player's location and publishes the photo hash so the mint is tied to that JPEG. The EXIF scan still reads the JPEG bytes. The picture is public, so putting the hash in the proof does not hide the photo.

```bash
pnpm --filter exifaway exifaway file ./photo.jpg
pnpm --filter exifaway exifaway photo 0xPHOTO_OBJECT --network testnet
pnpm --filter exifaway exifaway tx TRANSACTION_DIGEST --network mainnet
```

`file` only looks at a file on this machine. `photo` and `tx` are the checks anyone else can repeat from the Sui object. Use the same network the photo was minted on. The Mystic Yeti artwork is read from mainnet either way. The photo blob lives on the Walrus network of that mint.
