import React from "react";
import { MarketsHomePage } from "@orderly.network/markets";
import type { API } from "@orderly.network/types";

interface MarketsWorkspaceProps {
  onSymbolChange: (symbol: API.Symbol) => void;
}

export const MarketsWorkspace: React.FC<MarketsWorkspaceProps> = ({
  onSymbolChange,
}) => {
  return (
    <div className="w-full min-h-[calc(100vh-88px)] bg-[#F4F6FA] dark:bg-[#0B0F17] transition-colors">
      <MarketsHomePage onSymbolChange={onSymbolChange} />
    </div>
  );
};
