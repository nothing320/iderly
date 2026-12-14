import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TradingPage, type TradingPageProps } from "@orderly.network/trading";
import type { API } from "@orderly.network/types";
import type { DexConfig, DexThemeMode } from "../config/dexConfig";
import { OrderlyKlineChart } from "./OrderlyKlineChart";

interface TradingWorkspaceProps {
  symbol: string;
  config: DexConfig;
  theme: DexThemeMode;
  onSymbolChange: (symbol: API.Symbol) => void;
}

export const TradingWorkspace: React.FC<TradingWorkspaceProps> = ({
  symbol,
  config,
  theme,
  onSymbolChange,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [klineMountNode, setKlineMountNode] = useState<HTMLElement | null>(null);

  const hasCustomTvScript = Boolean(config.tradingViewScriptSrc.trim());

  const tradingViewConfig = useMemo<TradingPageProps["tradingViewConfig"]>(
    () => ({
      library_path: config.tradingViewLibraryPath || "/charting_library/",
      scriptSRC: hasCustomTvScript ? config.tradingViewScriptSrc : undefined,
      theme,
      colorConfig:
        theme === "dark"
          ? {
              chartBG: "#0E131D",
              upColor: "#16A34A",
              downColor: "#DC2626",
              pnlUpColor: "#16A34A",
              pnlDownColor: "#DC2626",
              pnlZeroColor: "#94A3B8",
              textColor: "#CBD5E1",
              qtyTextColor: "#F8FAFC",
            }
          : {
              chartBG: "#FFFFFF",
              upColor: "#15803D",
              downColor: "#DC2626",
              pnlUpColor: "#15803D",
              pnlDownColor: "#DC2626",
              pnlZeroColor: "#64748B",
              textColor: "#334155",
              qtyTextColor: "#0F172A",
            },
    }),
    [config.tradingViewLibraryPath, config.tradingViewScriptSrc, hasCustomTvScript, theme],
  );

  useEffect(() => {
    if (hasCustomTvScript) {
      setKlineMountNode(null);
      return;
    }

    const root = wrapperRef.current;
    if (!root) return;

    const findTarget = () => {
      const target = root.querySelector(".oui-tradingview-root") as HTMLElement | null;
      setKlineMountNode((prev) => (prev === target ? prev : target));
    };

    findTarget();
    const observer = new MutationObserver(findTarget);
    observer.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
    };
  }, [hasCustomTvScript, symbol]);

  return (
    <div
      ref={wrapperRef}
      data-trading-workspace="true"
      data-builtin-kline={hasCustomTvScript ? "false" : "true"}
      className="w-full h-full min-h-0 flex-1 flex flex-col"
    >
      <TradingPage
        symbol={symbol}
        onSymbolChange={onSymbolChange}
        tradingViewConfig={tradingViewConfig}
        sharePnLConfig={{
          backgroundImages: [],
        }}
      />
      {!hasCustomTvScript &&
        klineMountNode &&
        createPortal(
          <OrderlyKlineChart
            symbol={symbol}
            networkId={config.networkId}
            theme={theme}
          />,
          klineMountNode,
        )}
    </div>
  );
};
