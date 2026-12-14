import type { KeyWatch, Watch } from "./model.ts";

/** Public half of the Go Yetis release key. Same hex as web/release-public.txt. */
export const GO_YETIS: KeyWatch = {
  id: "goyetis",
  mode: "key",
  label: "Go Yetis",
  pageHost: "goyetis.wal.app",
  publicKey: "d05b9cbe765e5c7372eff1dcc63cd6692e148e35eff1a0c45a6d5c090a6f1aa2",
  siteObjectId: "0x59dbff4fae0fad3abc7db9b582a9684b73bf1052465544058a30c126eae13253",
  network: "mainnet",
};

export function watchesForHost(saved: Watch[], hostname: string): Watch[] {
  if (hostname === GO_YETIS.pageHost) return [GO_YETIS];
  return saved.filter((watch) => watch.pageHost === hostname);
}
