import React, { useEffect, useMemo } from "react";
import { WalletConnectorProvider } from "@orderly.network/wallet-connector";
import { OrderlyAppProvider } from "@orderly.network/react-app";
import type { RouteOption } from "@orderly.network/types";
import type { DexConfig } from "../config/dexConfig";
import { DexBrandLogo, DexBrandMark } from "./DexBrandLogo";
import { impulseArmorPlugin } from "../armor/impulseArmorPlugin";
import { armorStore } from "../armor/armorStore";

interface OrderlyProvidersProps {
  config: DexConfig;
  onRouteChange: (option: RouteOption) => void;
  children: React.ReactNode;
}

const EVM_CHAIN_FILTER = {
  mainnet: [
    { id: 42161 }, // Arbitrum One
    { id: 8453 },  // Base
    { id: 10 },    // Optimism
    { id: 1 },     // Ethereum
  ],
  testnet: [
    { id: 421614 },   // Arbitrum Sepolia
    { id: 84532 },    // Base Sepolia
    { id: 11155420 }, // Optimism Sepolia
  ],
};

export const OrderlyProviders: React.FC<OrderlyProvidersProps> = ({
  config,
  onRouteChange,
  children,
}) => {
  const providerKey = `${config.networkId}::${config.brokerId}`;

  useEffect(() => {
    armorStore.setIdentity(config.networkId);
  }, [config.networkId]);

  const plugins = useMemo(() => [impulseArmorPlugin], []);

  const appIcons = useMemo(
    () => ({
      main: {
        component: <DexBrandLogo name={config.brokerName} />,
      },
      secondary: {
        component: <DexBrandMark className="w-6 h-6" />,
      },
    }),
    [config.brokerName],
  );

  const defaultChain = useMemo(
    () => ({
      mainnet: { id: 42161 },
      testnet: { id: 421614 },
    }),
    [],
  );

  return (
    <WalletConnectorProvider key={`wallet-${providerKey}`}>
      <OrderlyAppProvider
        key={`app-${providerKey}`}
        brokerId={config.brokerId}
        brokerName={config.brokerName}
        networkId={config.networkId}
        appIcons={appIcons}
        chainFilter={EVM_CHAIN_FILTER}
        defaultChain={defaultChain}
        features={{ prediction: false }}
        plugins={plugins}
        onRouteChange={onRouteChange}
      >
        {children}
      </OrderlyAppProvider>
    </WalletConnectorProvider>
  );
};
