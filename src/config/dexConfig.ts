export type DexNetworkId = "testnet" | "mainnet";
export type DexThemeMode = "light" | "dark";

export interface DexConfig {
  networkId: DexNetworkId;
  brokerId: string;
  brokerName: string;
  tradingViewScriptSrc: string;
  tradingViewLibraryPath: string;
}

export const STORAGE_KEYS = {
  networkId: "impulse_armor_network_id",
  brokerId: "impulse_armor_broker_id",
  brokerName: "impulse_armor_broker_name",
  activeSymbol: "impulse_armor_active_symbol",
  tvScriptSrc: "impulse_armor_tv_script_src",
  tvLibraryPath: "impulse_armor_tv_library_path",
  themeMode: "impulse_armor_theme_mode",
} as const;

export const DEFAULT_DEX_CONFIG: DexConfig = {
  networkId: "testnet",
  brokerId: "demo",
  brokerName: "Impulse Armor",
  tradingViewScriptSrc: "",
  tradingViewLibraryPath: "/charting_library/",
};

export const DEFAULT_SYMBOL = "PERP_BTC_USDC";

export const ORDERLY_REST_BASE: Record<DexNetworkId, string> = {
  testnet: "https://testnet-api-evm.orderly.org",
  mainnet: "https://api-evm.orderly.org",
};

export const SUPPORTED_EVM_CHAINS = {
  mainnet: [
    { name: "Arbitrum One", chainId: 42161, gasToken: "ETH", usdcContract: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" },
    { name: "Base", chainId: 8453, gasToken: "ETH", usdcContract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
    { name: "Optimism", chainId: 10, gasToken: "ETH", usdcContract: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85" },
  ],
  testnet: [
    { name: "Arbitrum Sepolia", chainId: 421614, gasToken: "ETH", usdcContract: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d" },
    { name: "Base Sepolia", chainId: 84532, gasToken: "ETH", usdcContract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" },
    { name: "Optimism Sepolia", chainId: 11155420, gasToken: "ETH", usdcContract: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7" },
  ],
} as const;

export function loadDexConfig(): DexConfig {
  if (typeof window === "undefined") return DEFAULT_DEX_CONFIG;
  try {
    const rawNetwork = localStorage.getItem(STORAGE_KEYS.networkId);
    const networkId: DexNetworkId =
      rawNetwork === "mainnet" || rawNetwork === "testnet" ? rawNetwork : DEFAULT_DEX_CONFIG.networkId;
    const brokerId = localStorage.getItem(STORAGE_KEYS.brokerId)?.trim() || DEFAULT_DEX_CONFIG.brokerId;
    const rawBrokerName = localStorage.getItem(STORAGE_KEYS.brokerName)?.trim();
    const brokerName =
      !rawBrokerName || rawBrokerName === "Veloce Perps"
        ? DEFAULT_DEX_CONFIG.brokerName
        : rawBrokerName;
    const tradingViewScriptSrc = localStorage.getItem(STORAGE_KEYS.tvScriptSrc)?.trim() || "";
    const tradingViewLibraryPath =
      localStorage.getItem(STORAGE_KEYS.tvLibraryPath)?.trim() || DEFAULT_DEX_CONFIG.tradingViewLibraryPath;

    return {
      networkId,
      brokerId,
      brokerName,
      tradingViewScriptSrc,
      tradingViewLibraryPath,
    };
  } catch {
    return DEFAULT_DEX_CONFIG;
  }
}

export function saveDexConfig(config: DexConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.networkId, config.networkId);
    localStorage.setItem(STORAGE_KEYS.brokerId, config.brokerId);
    localStorage.setItem(STORAGE_KEYS.brokerName, config.brokerName);
    localStorage.setItem(STORAGE_KEYS.tvScriptSrc, config.tradingViewScriptSrc);
    localStorage.setItem(STORAGE_KEYS.tvLibraryPath, config.tradingViewLibraryPath);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveSymbol(): string {
  if (typeof window === "undefined") return DEFAULT_SYMBOL;
  try {
    return localStorage.getItem(STORAGE_KEYS.activeSymbol) || DEFAULT_SYMBOL;
  } catch {
    return DEFAULT_SYMBOL;
  }
}

export function saveActiveSymbol(symbol: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.activeSymbol, symbol);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadThemeMode(): DexThemeMode {
  if (typeof window === "undefined") return "light";
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.themeMode);
    return raw === "dark" || raw === "light" ? raw : "light";
  } catch {
    return "light";
  }
}

export function saveThemeMode(theme: DexThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.themeMode, theme);
  } catch {
    // Ignore storage quota errors
  }
}
