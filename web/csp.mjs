// The privacy boundary is connect-src: the page cannot post GPS to an
// analytics host. script-src stays loose because the in-browser Groth16
// prover needs WASM and the page bootstraps from this origin.
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.walrus.space https://mysticyetinft.wal.app https://tiles.openfreemap.org",
  "font-src 'self' data:",
  "connect-src 'self' https://fullnode.testnet.sui.io wss://fullnode.testnet.sui.io https://fullnode.mainnet.sui.io wss://fullnode.mainnet.sui.io https://graphql.mainnet.sui.io https://faucet.testnet.sui.io https://*.walrus.space https://mysticyetinft.wal.app https://tiles.openfreemap.org https://overpass-api.de https://overpass.kumi.systems https://overpass.openstreetmap.fr https://my.slush.app https://api.slush.app https://api.coingecko.com https://api.dexscreener.com",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
