import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Scaffold, type MainNavItem } from "@orderly.network/ui-scaffold";
import type { API, RouteOption } from "@orderly.network/types";
import { Moon, Sun } from "lucide-react";
import { OrderlyProviders } from "./components/OrderlyProviders";
import { TradingWorkspace } from "./components/TradingWorkspace";
import { MarketsWorkspace } from "./components/MarketsWorkspace";
import { PortfolioWorkspace } from "./components/PortfolioWorkspace";
import { BrokerSetupWorkspace } from "./components/BrokerSetupWorkspace";
import { ArmorWorkspace } from "./components/ArmorWorkspace";
import {
  loadActiveSymbol,
  loadDexConfig,
  loadThemeMode,
  saveActiveSymbol,
  saveDexConfig,
  saveThemeMode,
  type DexConfig,
  type DexNetworkId,
  type DexThemeMode,
} from "./config/dexConfig";

const VALID_PREFIXES = ["/trading", "/armor", "/markets", "/portfolio", "/broker-setup"];

function resolveInitialRoute(): string {
  if (typeof window === "undefined") return "/armor";
  const hash = window.location.hash.replace(/^#/, "");
  if (hash && VALID_PREFIXES.some((prefix) => hash.startsWith(prefix))) {
    return hash;
  }
  return "/armor";
}

export default function App() {
  const [config, setConfig] = useState<DexConfig>(() => loadDexConfig());
  const [theme, setTheme] = useState<DexThemeMode>(() => loadThemeMode());
  const [activeRoute, setActiveRoute] = useState<string>(() => resolveInitialRoute());
  const [activeSymbol, setActiveSymbol] = useState<string>(() => loadActiveSymbol());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    saveThemeMode(theme);
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const navigate = useCallback((nextRoute: string) => {
    setActiveRoute(nextRoute);
    if (typeof window !== "undefined") {
      window.location.hash = nextRoute;
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setActiveRoute(resolveInitialRoute());
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const handleUpdateConfig = useCallback((next: DexConfig) => {
    saveDexConfig(next);
    setConfig(next);
  }, []);

  const handleQuickNetworkSwitch = useCallback(
    (networkId: DexNetworkId) => {
      if (networkId === config.networkId) return;
      handleUpdateConfig({ ...config, networkId });
    },
    [config, handleUpdateConfig],
  );

  const handleSymbolChange = useCallback(
    (market: API.Symbol) => {
      if (!market?.symbol) return;
      saveActiveSymbol(market.symbol);
      setActiveSymbol(market.symbol);
      if (!activeRoute.startsWith("/trading")) {
        navigate("/trading");
      }
    },
    [activeRoute, navigate],
  );

  const handleRouteChange = useCallback(
    (option: RouteOption) => {
      if (!option?.href) return;

      if (option.target === "_blank") {
        return;
      }

      if (option.href.startsWith("/perp/")) {
        const extracted = option.href.replace("/perp/", "").split("?")[0];
        if (extracted) {
          saveActiveSymbol(extracted);
          setActiveSymbol(extracted);
        }
        navigate("/trading");
        return;
      }

      if (option.href.startsWith("/portfolio")) {
        navigate(option.href);
        return;
      }

      if (option.href.startsWith("/markets")) {
        navigate("/markets");
        return;
      }

      if (option.href.startsWith("/armor")) {
        navigate("/armor");
        return;
      }

      if (option.href.startsWith("/trading")) {
        navigate("/trading");
        return;
      }

      if (option.href.startsWith("/broker-setup")) {
        navigate("/broker-setup");
        return;
      }

      navigate("/armor");
    },
    [navigate],
  );

  const mainMenus = useMemo<MainNavItem[]>(
    () => [
      {
        name: "Armor",
        href: "/armor",
      },
      {
        name: "Trading",
        href: "/trading",
        activeHrefs: ["/trading", "/perp"],
      },
      {
        name: "Markets",
        href: "/markets",
      },
      {
        name: "Portfolio",
        href: "/portfolio",
        activeHrefs: [
          "/portfolio",
          "/portfolio/positions",
          "/portfolio/orders",
          "/portfolio/assets",
          "/portfolio/feeTier",
          "/portfolio/apiKey",
          "/portfolio/history",
          "/portfolio/setting",
        ],
      },
      {
        name: "Broker Setup",
        href: "/broker-setup",
      },
    ],
    [],
  );

  const renderPage = () => {
    if (activeRoute.startsWith("/armor")) {
      return <ArmorWorkspace onNavigate={navigate} />;
    }
    if (activeRoute.startsWith("/markets")) {
      return <MarketsWorkspace onSymbolChange={handleSymbolChange} />;
    }
    if (activeRoute.startsWith("/portfolio")) {
      return (
        <PortfolioWorkspace
          currentPath={activeRoute}
          onNavigate={navigate}
          onSymbolChange={handleSymbolChange}
        />
      );
    }
    if (activeRoute.startsWith("/broker-setup")) {
      return (
        <BrokerSetupWorkspace
          config={config}
          onUpdateConfig={handleUpdateConfig}
          onNavigate={navigate}
        />
      );
    }
    return (
      <TradingWorkspace
        symbol={activeSymbol}
        config={config}
        theme={theme}
        onSymbolChange={handleSymbolChange}
      />
    );
  };

  return (
    <OrderlyProviders config={config} onRouteChange={handleRouteChange}>
      <Scaffold
        classNames={{
          container: "!oui-min-w-0 !oui-h-auto oui-flex-1",
          content: "oui-w-full oui-min-w-0",
        }}
        mainNavProps={{
          initialMenu: activeRoute.startsWith("/portfolio")
            ? "/portfolio"
            : activeRoute,
          mainMenus,
          trailing: (
            <div className="flex items-center gap-2 mr-1.5 shrink-0">
              <div className="hidden xl:flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700/60 shrink-0">
                <button
                  type="button"
                  onClick={() => handleQuickNetworkSwitch("testnet")}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    config.networkId === "testnet"
                      ? "bg-white dark:bg-[#192130] text-amber-700 dark:text-amber-300 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  Testnet
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickNetworkSwitch("mainnet")}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    config.networkId === "mainnet"
                      ? "bg-white dark:bg-[#192130] text-emerald-700 dark:text-emerald-400 shadow-2xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  Mainnet
                </button>
              </div>
              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
                title={theme === "light" ? "Dark Mode" : "Light Mode"}
                className="w-8 h-8 rounded-full inline-flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121824] text-[#0B429C] dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-[#192130] transition-colors shrink-0"
              >
                {theme === "light" ? (
                  <Moon className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4" />
                )}
              </button>
            </div>
          ),
        }}
        footerProps={{
          poweredBy: false,
          trailing: (
            <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
              <span>
                Broker: <span className="font-mono text-slate-900 dark:text-slate-200">{config.brokerId}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Network:{" "}
                <span
                  className={
                    config.networkId === "mainnet"
                      ? "text-emerald-700 dark:text-emerald-400 font-medium"
                      : "text-amber-700 dark:text-amber-300 font-medium"
                  }
                >
                  {config.networkId === "mainnet" ? "Mainnet" : "Testnet"}
                </span>
              </span>
            </div>
          ),
        }}
        routerAdapter={{
          currentPath: activeRoute,
          onRouteChange: handleRouteChange,
        }}
      >
        {renderPage()}
      </Scaffold>
    </OrderlyProviders>
  );
}
