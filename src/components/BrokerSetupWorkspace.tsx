import React, { useState } from "react";
import { useAccount, useCollateral, useWalletConnector } from "@orderly.network/hooks";
import { AccountStatusEnum } from "@orderly.network/types";
import { Check, ArrowRight, ExternalLink, RotateCcw, AlertTriangle, Shield } from "lucide-react";
import {
  DEFAULT_DEX_CONFIG,
  ORDERLY_REST_BASE,
  SUPPORTED_EVM_CHAINS,
  type DexConfig,
  type DexNetworkId,
} from "../config/dexConfig";

interface BrokerSetupWorkspaceProps {
  config: DexConfig;
  onUpdateConfig: (next: DexConfig) => void;
  onNavigate: (path: string) => void;
}

const BUILDER_FEE_TIERS = [
  {
    tier: "Public",
    requirement: "< $50M monthly volume or < 100K $ORDER staked",
    takerBps: "3.00 bps",
    makerRebate: "0.00 bps",
  },
  {
    tier: "Silver",
    requirement: "$50M+ monthly volume or 100K+ $ORDER staked",
    takerBps: "2.75 bps",
    makerRebate: "-0.05 bps",
  },
  {
    tier: "Gold",
    requirement: "$200M+ monthly volume or 300K+ $ORDER staked",
    takerBps: "2.50 bps",
    makerRebate: "-0.10 bps",
  },
] as const;

export const BrokerSetupWorkspace: React.FC<BrokerSetupWorkspaceProps> = ({
  config,
  onUpdateConfig,
  onNavigate,
}) => {
  const { state: accountState, createAccount, createOrderlyKey } = useAccount();
  const { wallet, connectedChain, connect } = useWalletConnector();
  const collateral = useCollateral({ dp: 2 });

  const [brokerIdInput, setBrokerIdInput] = useState(config.brokerId);
  const [brokerNameInput, setBrokerNameInput] = useState(config.brokerName);
  const [tvScriptInput, setTvScriptInput] = useState(config.tradingViewScriptSrc);
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<"connect" | "account" | "key" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isConnected = Boolean(wallet?.accounts?.[0]?.address);
  const walletAddress = wallet?.accounts?.[0]?.address || accountState.address;
  const activeChainId = connectedChain?.id ? Number(connectedChain.id) : undefined;
  const expectedChains = SUPPORTED_EVM_CHAINS[config.networkId];
  const isSupportedChain =
    activeChainId !== undefined &&
    expectedChains.some((c) => c.chainId === activeChainId);

  const isAccountRegistered = accountState.status >= AccountStatusEnum.SignedIn || Boolean(accountState.accountId);
  const isTradingEnabled = accountState.status === AccountStatusEnum.EnableTrading;
  const hasCollateral = (collateral.totalCollateral ?? 0) > 0;

  const handleNetworkSwitch = (nextNetwork: DexNetworkId) => {
    if (nextNetwork === config.networkId) return;
    onUpdateConfig({
      ...config,
      networkId: nextNetwork,
    });
    setFormFeedback(
      `Switched environment to ${nextNetwork === "testnet" ? "Testnet" : "Mainnet"}. Orderly SDK re-initialized.`,
    );
  };

  const handleSaveBrokerConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedBrokerId = brokerIdInput.trim();
    const cleanedBrokerName = brokerNameInput.trim() || "Impulse Armor";

    if (!cleanedBrokerId || !/^[a-zA-Z0-9_-]+$/.test(cleanedBrokerId)) {
      setFormFeedback("Broker ID must contain only letters, numbers, underscores, or hyphens.");
      return;
    }

    onUpdateConfig({
      ...config,
      brokerId: cleanedBrokerId,
      brokerName: cleanedBrokerName,
      tradingViewScriptSrc: tvScriptInput.trim(),
    });
    setFormFeedback(
      `Saved configuration for Broker ID "${cleanedBrokerId}" (${config.networkId}).`,
    );
  };

  const handleResetToDemo = () => {
    setBrokerIdInput(DEFAULT_DEX_CONFIG.brokerId);
    setBrokerNameInput(DEFAULT_DEX_CONFIG.brokerName);
    setTvScriptInput("");
    onUpdateConfig({
      ...DEFAULT_DEX_CONFIG,
      networkId: config.networkId,
    });
    setFormFeedback('Reset Broker ID to "demo".');
  };

  const handleConnectWallet = async () => {
    setActionError(null);
    setActionBusy("connect");
    try {
      await connect({ autoSelect: { disableModals: false, label: "" } });
    } catch (err) {
      setActionError((err as Error).message || "Wallet connection was cancelled.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleRegisterAccount = async () => {
    setActionError(null);
    setActionBusy("account");
    try {
      await createAccount();
    } catch (err) {
      setActionError((err as Error).message || "Account registration signature failed.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleCreateOrderlyKey = async () => {
    setActionError(null);
    setActionBusy("key");
    try {
      await createOrderlyKey(true);
    } catch (err) {
      setActionError((err as Error).message || "Orderly Key signature failed.");
    } finally {
      setActionBusy(null);
    }
  };

  const onboardingSteps = [
    {
      step: "01",
      title: "Connect EVM Wallet",
      detail: isConnected && walletAddress
        ? `Connected ${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
        : "Connect MetaMask, Rabby, or any injected EVM wallet.",
      done: isConnected,
      actionLabel: "Connect Wallet",
      onAction: handleConnectWallet,
      busy: actionBusy === "connect",
      disabled: isConnected,
    },
    {
      step: "02",
      title: `Switch to Supported ${config.networkId === "testnet" ? "Testnet" : "Mainnet"} Chain`,
      detail: isSupportedChain
        ? `Active EVM Chain ID ${activeChainId}`
        : `Select ${expectedChains.map((c) => c.name).join(" / ")} in the header chain menu.`,
      done: isSupportedChain,
      actionLabel: "Open Trading",
      onAction: () => onNavigate("/trading"),
      busy: false,
      disabled: false,
    },
    {
      step: "03",
      title: `Register Account on Broker "${config.brokerId}"`,
      detail: isAccountRegistered
        ? `Account ID ${accountState.accountId ? `${accountState.accountId.slice(0, 10)}...` : "active"}`
        : "Sign one gasless EIP-712 message to derive your isolated Orderly Account ID.",
      done: isAccountRegistered,
      actionLabel: "Register Account",
      onAction: handleRegisterAccount,
      busy: actionBusy === "account",
      disabled: !isConnected || isAccountRegistered,
    },
    {
      step: "04",
      title: "Enable Gasless Ed25519 Orderly Key",
      detail: isTradingEnabled
        ? "Orderly Key active — instant gasless order placement enabled."
        : "Sign once to authorize an ephemeral Ed25519 key for orderbook execution.",
      done: isTradingEnabled,
      actionLabel: "Enable Trading",
      onAction: handleCreateOrderlyKey,
      busy: actionBusy === "key",
      disabled: !isAccountRegistered || isTradingEnabled,
    },
    {
      step: "05",
      title: "Deposit USDC into Omnichain Vault",
      detail: hasCollateral
        ? `Available collateral: $${collateral.freeCollateral.toFixed(2)} USDC`
        : config.networkId === "testnet"
          ? "Claim testnet USDC from Circle Faucet, then deposit from Portfolio Assets."
          : "Deposit USDC from Arbitrum, Base, or Optimism to start trading.",
      done: hasCollateral,
      actionLabel: "Open Assets",
      onAction: () => onNavigate("/portfolio/assets"),
      busy: false,
      disabled: false,
    },
  ];

  return (
    <div className="w-full min-h-[calc(100vh-88px)] bg-[#F4F6FA] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 px-4 py-6 md:px-8 transition-colors">
      <div className="max-w-[1200px] mx-auto space-y-8">
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-[#0B429C] dark:text-blue-400">
              <span>Non-Custodial Orderly SDK</span>
              <span aria-hidden="true">·</span>
              <span>EVM Omnichain CLOB</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 dark:text-amber-300">
                {config.networkId === "testnet" ? "Testnet Mode" : "Mainnet Mode"}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {config.brokerName}{" "}
              <span className="text-[#0B429C] dark:text-blue-400">Broker Setup</span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Non-custodial perpetual execution powered by Orderly Network.{" "}
              <span className="font-medium text-slate-900 dark:text-slate-200 underline decoration-amber-600/80 decoration-2 underline-offset-4">
                Test with <span className="font-mono">demo</span> Broker ID first, graduate to Mainnet anytime.
              </span>
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="https://orderly.network/docs/home"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121824] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#192130] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Orderly Docs</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => onNavigate("/trading")}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#0B429C] dark:bg-blue-600 text-white hover:bg-[#083278] dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Go to Trading</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 1: Environment & Broker Config + Live Onboarding Checklist */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Environment & Broker Configuration Form */}
          <div className="lg:col-span-5 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                01. Environment &amp; Broker Identity
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Switching environment or Broker ID re-initializes the SDK provider cleanly.
              </p>
            </div>

            {/* Testnet / Mainnet Switcher */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Orderly Network Environment
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleNetworkSwitch("testnet")}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.networkId === "testnet"
                      ? "bg-white dark:bg-[#192130] text-amber-700 dark:text-amber-300 border border-amber-600/30 dark:border-amber-500/30 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
                  }`}
                >
                  Testnet (Sandbox)
                </button>
                <button
                  type="button"
                  onClick={() => handleNetworkSwitch("mainnet")}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.networkId === "mainnet"
                      ? "bg-white dark:bg-[#192130] text-emerald-700 dark:text-emerald-400 border border-emerald-600/30 dark:border-emerald-500/30 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent"
                  }`}
                >
                  Mainnet (Live)
                </button>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Endpoint: {ORDERLY_REST_BASE[config.networkId]}
              </p>
            </div>

            {config.networkId === "mainnet" && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/25 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Mainnet mode settles real USDC across Arbitrum, Base, and Optimism. Verify your custom Broker ID before live launch.
                </span>
              </div>
            )}

            <form onSubmit={handleSaveBrokerConfig} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="broker-id-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Broker ID
                </label>
                <input
                  id="broker-id-input"
                  type="text"
                  value={brokerIdInput}
                  onChange={(e) => setBrokerIdInput(e.target.value)}
                  placeholder="demo"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B429C] dark:focus:border-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="broker-name-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  DEX Display Name
                </label>
                <input
                  id="broker-name-input"
                  type="text"
                  value={brokerNameInput}
                  onChange={(e) => setBrokerNameInput(e.target.value)}
                  placeholder="Impulse Armor"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B429C] dark:focus:border-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="tv-script-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Optional TradingView Charting Library Script
                </label>
                <input
                  id="tv-script-input"
                  type="text"
                  value={tvScriptInput}
                  onChange={(e) => setTvScriptInput(e.target.value)}
                  placeholder="Leave blank for built-in live Orderly candlestick chart"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B429C] dark:focus:border-blue-500"
                />
              </div>

              {formFeedback && (
                <p className="text-xs font-medium text-[#0B429C] dark:text-blue-400">{formFeedback}</p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[#0B429C] dark:bg-blue-600 text-white hover:bg-[#083278] dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                >
                  Apply Configuration
                </button>
                <button
                  type="button"
                  onClick={handleResetToDemo}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#192130] transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Demo</span>
                </button>
              </div>
            </form>
          </div>

          {/* Right: Live Wallet & Account Checklist */}
          <div className="lg:col-span-7 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  02. Live Trader &amp; Vault Checklist
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Real-time status read from your connected EVM wallet and Orderly account hooks.
                </p>
              </div>
              {config.networkId === "testnet" && (
                <a
                  href="https://faucet.circle.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-[#0B429C] dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-[#192130] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Circle USDC Faucet</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {actionError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-xs text-red-700 dark:text-red-300">
                {actionError}
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {onboardingSteps.map((item) => (
                <div
                  key={item.step}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center text-[11px] font-mono shrink-0 border ${
                        item.done
                          ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-600/35 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-400"
                          : "bg-slate-50 dark:bg-[#0B0F17] border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {item.done ? <Check className="w-3.5 h-3.5" /> : item.step}
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">{item.detail}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={item.disabled || item.busy}
                    onClick={item.onAction}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      item.done
                        ? "bg-emerald-50 dark:bg-[#0B0F17] text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 cursor-default"
                        : item.disabled
                          ? "bg-slate-100 dark:bg-[#0B0F17] text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-800 cursor-not-allowed"
                          : "bg-slate-50 dark:bg-[#192130] text-[#0B429C] dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:border-[#0B429C] dark:hover:border-blue-500/50 hover:bg-blue-50/50 dark:hover:text-blue-300"
                    }`}
                  >
                    {item.busy ? "Signing..." : item.done ? "Completed" : item.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: How to Graduate Your Own Broker ID & Fee Tiers */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Graduation Guide */}
          <div className="lg:col-span-6 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                03. Graduating to Your Own Broker ID
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Follow Orderly&apos;s official Builder Onboarding flow to earn trading fee margins from day one.
              </p>
            </div>

            <ol className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>
                <span className="font-semibold text-slate-900 dark:text-slate-100">1. Create Builder Profile:</span>{" "}
                Visit Orderly ONE (<span className="font-mono text-[#0B429C] dark:text-blue-400">dex.orderly.network</span>) or the Builder Portal to reserve your unique <span className="font-mono text-slate-900 dark:text-slate-100">broker_id</span>.
              </li>
              <li>
                <span className="font-semibold text-slate-900 dark:text-slate-100">2. Pay Graduation Fee:</span>{" "}
                Complete broker graduation with the one-time <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">$10</span> graduation fee (payable in USDC, USDT, or ORDER) and bind your revenue wallet.
              </li>
              <li>
                <span className="font-semibold text-slate-900 dark:text-slate-100">3. Set Your Fee Markup:</span>{" "}
                Configure your DEX&apos;s maker/taker fee above Orderly&apos;s base tier. You keep the positive spread automatically on every trade routed through your Broker ID.
              </li>
              <li>
                <span className="font-semibold text-slate-900 dark:text-slate-100">4. Activate Here:</span>{" "}
                Enter your graduated <span className="font-mono text-slate-900 dark:text-slate-100">brokerId</span> in Section 01 above, switch to Mainnet, and trade on shared omnichain liquidity.
              </li>
            </ol>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <a
                href="https://dex.orderly.network/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#0B429C] dark:bg-blue-600 text-white hover:bg-[#083278] dark:hover:bg-blue-500 transition-colors whitespace-nowrap"
              >
                <span>Open Orderly ONE</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://orderly.network/docs/build-on-omnichain/building-on-orderly"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#192130] transition-colors whitespace-nowrap"
              >
                <span>Builder Docs</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Builder Fee Tiers Table */}
          <div className="lg:col-span-6 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                04. Builder Staking Fee Tiers &amp; Supported EVM Chains
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Orderly base fee tiers determine your minimum taker cost; any fee charged above this is your DEX revenue.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">Tier</th>
                    <th className="py-2 px-3">Qualification</th>
                    <th className="py-2 px-3 text-right">Base Taker</th>
                    <th className="py-2 pl-3 text-right">Maker Rebate Cap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {BUILDER_FEE_TIERS.map((row) => (
                    <tr key={row.tier} className="hover:bg-slate-50 dark:hover:bg-[#192130]/50">
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">{row.tier}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{row.requirement}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{row.takerBps}</td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{row.makerRebate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Active EVM Chains Table */}
            <div className="pt-2 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">
                      {config.networkId === "testnet" ? "Testnet Chain" : "Mainnet Chain"}
                    </th>
                    <th className="py-2 px-3 text-right">Chain ID</th>
                    <th className="py-2 pl-3 text-right">USDC Settlement Contract</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {expectedChains.map((chain) => (
                    <tr key={chain.chainId} className="hover:bg-slate-50 dark:hover:bg-[#192130]/50">
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-200">{chain.name}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {chain.chainId}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {chain.usdcContract.slice(0, 8)}...{chain.usdcContract.slice(-6)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
