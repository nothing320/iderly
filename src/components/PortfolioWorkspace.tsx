import React from "react";
import {
  OverviewModule,
  PositionsModule,
  OrdersModule,
  AssetsModule,
  FeeTierModule,
  APIManagerModule,
  HistoryModule,
  SettingModule,
  PortfolioLeftSidebarPath,
} from "@orderly.network/portfolio";
import type { API } from "@orderly.network/types";

interface PortfolioWorkspaceProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onSymbolChange: (symbol: API.Symbol) => void;
}

const PORTFOLIO_TABS = [
  { label: "Overview", path: PortfolioLeftSidebarPath.Overview },
  { label: "Positions", path: PortfolioLeftSidebarPath.Positions },
  { label: "Orders", path: PortfolioLeftSidebarPath.Orders },
  { label: "Assets", path: PortfolioLeftSidebarPath.Assets },
  { label: "History", path: PortfolioLeftSidebarPath.History },
  { label: "Fee Tier", path: PortfolioLeftSidebarPath.FeeTier },
  { label: "API Keys", path: PortfolioLeftSidebarPath.ApiKey },
  { label: "Settings", path: PortfolioLeftSidebarPath.Setting },
] as const;

export const PortfolioWorkspace: React.FC<PortfolioWorkspaceProps> = ({
  currentPath,
  onNavigate,
  onSymbolChange,
}) => {
  const activeTab =
    PORTFOLIO_TABS.find((tab) => currentPath === tab.path)?.path ||
    PortfolioLeftSidebarPath.Overview;

  const renderContent = () => {
    switch (activeTab) {
      case PortfolioLeftSidebarPath.Positions:
        return <PositionsModule.PositionsPage onSymbolChange={onSymbolChange} />;
      case PortfolioLeftSidebarPath.Orders:
        return <OrdersModule.OrdersPage onSymbolChange={onSymbolChange} />;
      case PortfolioLeftSidebarPath.Assets:
        return <AssetsModule.AssetsPage />;
      case PortfolioLeftSidebarPath.History:
        return <HistoryModule.HistoryPage />;
      case PortfolioLeftSidebarPath.FeeTier:
        return <FeeTierModule.FeeTierPage />;
      case PortfolioLeftSidebarPath.ApiKey:
        return <APIManagerModule.APIManagerPage />;
      case PortfolioLeftSidebarPath.Setting:
        return <SettingModule.SettingPage />;
      case PortfolioLeftSidebarPath.Overview:
      default:
        return <OverviewModule.OverviewPage />;
    }
  };

  return (
    <div className="w-full min-h-[calc(100vh-88px)] bg-[#F4F6FA] dark:bg-[#0B0F17] px-4 py-5 md:px-6 transition-colors">
      <div className="max-w-[1400px] mx-auto space-y-5">
        {/* Sub-navigation bar */}
        <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          {PORTFOLIO_TABS.map((tab) => {
            const isActive = activeTab === tab.path;
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => onNavigate(tab.path)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? "bg-[#0B429C] text-white dark:bg-blue-600 dark:text-white"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#192130]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Active Portfolio Page */}
        <div className="w-full">{renderContent()}</div>
      </div>
    </div>
  );
};
