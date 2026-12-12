/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly NEXT_PUBLIC_SUI_NETWORK?: string;
  readonly NEXT_PUBLIC_PACKAGE_ID?: string;
  readonly NEXT_PUBLIC_REGISTRY_ID?: string;
  readonly NEXT_PUBLIC_TESTNET_PACKAGE_ID?: string;
  readonly NEXT_PUBLIC_TESTNET_REGISTRY_ID?: string;
  readonly NEXT_PUBLIC_MAINNET_PACKAGE_ID?: string;
  readonly NEXT_PUBLIC_MAINNET_REGISTRY_ID?: string;
  readonly NEXT_PUBLIC_STORAGE_FEE_MIST?: string;
  readonly NEXT_PUBLIC_TREASURY_ADDRESS?: string;
  readonly NEXT_PUBLIC_WALRUS_PUBLISHER?: string;
  readonly NEXT_PUBLIC_WALRUS_AGGREGATOR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
