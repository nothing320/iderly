import React, { useEffect, useMemo, useState } from "react";
import {
  useAccount,
  useCollateral,
  useConfig,
  usePositionStream,
  useStatisticsDaily,
} from "@orderly.network/hooks";
import { toast } from "@orderly.network/ui";
import {
  ArrowRight,
  Clock,
  Lock,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import type { DexNetworkId } from "../config/dexConfig";
import {
  armorStore,
  getUtcDateKey,
  isTimeLockActive,
  useArmorStore,
} from "../armor/armorStore";

interface ArmorWorkspaceProps {
  onNavigate: (route: string) => void;
}

const MAX_TRADE_PRESETS = [1, 2, 3, 5, 10] as const;

const LOCK_DURATIONS = [
  { label: "1 Hour", ms: 1 * 60 * 60 * 1000 },
  { label: "4 Hours", ms: 4 * 60 * 60 * 1000 },
  { label: "12 Hours", ms: 12 * 60 * 60 * 1000 },
  { label: "24 Hours", ms: 24 * 60 * 60 * 1000 },
] as const;

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return "00:00:00";
  const totalSec = Math.floor(msRemaining / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
}

function formatUtcTime(ts: number): string {
  return new Date(ts).toISOString().slice(11, 19);
}

export const ArmorWorkspace: React.FC<ArmorWorkspaceProps> = ({ onNavigate }) => {
  const snap = useArmorStore();
  const { config, ledger, evaluation } = snap;
  const networkId = useConfig<DexNetworkId>("networkId", "testnet");
  const { account, state } = useAccount();
  const { totalCollateral, unsettledPnL } = useCollateral({ dp: 2 });
  const [{ rows: positionRows }] = usePositionStream("all", {
    includedPendingOrder: false,
  });

  const todayKey = getUtcDateKey();
  const [dailyStats] = useStatisticsDaily(
    { startDate: todayKey, endDate: todayKey },
    { ignoreAggregation: false },
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [maxTradesDraft, setMaxTradesDraft] = useState(() => String(config.maxDailyTrades.limit));

  useEffect(() => {
    setMaxTradesDraft(String(config.maxDailyTrades.limit));
  }, [config.maxDailyTrades.limit]);

  useEffect(() => {
    const resolvedNet: DexNetworkId = networkId === "mainnet" ? "mainnet" : "testnet";
    armorStore.setIdentity(resolvedNet, account?.accountId, state.address);
  }, [networkId, account?.accountId, state.address]);

  const timeLocked = isTimeLockActive(config, nowMs);

  useEffect(() => {
    if (!timeLocked && evaluation.cooldownRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      armorStore.refreshTick();
    }, 1000);
    return () => window.clearInterval(id);
  }, [timeLocked, evaluation.cooldownRemainingSec]);

  const openPositionsCount = useMemo(
    () => (positionRows ?? []).filter((row) => Math.abs(Number(row.position_qty ?? 0)) > 0).length,
    [positionRows],
  );

  const dailyRealizedPnl = useMemo(() => {
    if (!Array.isArray(dailyStats) || dailyStats.length === 0) return 0;
    const entry = dailyStats.find((d) => String(d?.date ?? "").startsWith(todayKey)) ?? dailyStats[0];
    const val = Number(entry?.pnl ?? 0);
    return Number.isFinite(val) ? val : 0;
  }, [dailyStats, todayKey]);

  const liveEquity = Number(totalCollateral ?? 0);
  const liveDailyPnl = dailyRealizedPnl + Number(unsettledPnL ?? 0);
  const liveDailyPnlPct = liveEquity > 0 ? (liveDailyPnl / liveEquity) * 100 : null;

  const armedCount = useMemo(() => {
    let count = 0;
    if (config.maxDailyTrades.enabled) count += 1;
    if (config.maxLeverage.enabled) count += 1;
    if (config.requireStopLoss.enabled) count += 1;
    if (config.maxRiskPerTradePct.enabled) count += 1;
    if (config.dailyLossLimitPct.enabled) count += 1;
    if (config.maxOpenPositions.enabled) count += 1;
    if (config.lossCooldown.enabled) count += 1;
    return count;
  }, [config]);

  const applyConfigUpdate = (updater: Parameters<typeof armorStore.updateConfig>[0]) => {
    const res = armorStore.updateConfig(updater);
    if (!res.ok && res.error) {
      toast.error(res.error);
    }
    return res.ok;
  };

  const handleMaxTradesInput = (raw: string) => {
    const cleaned = raw.replace(/[^0-9]/g, "");
    setMaxTradesDraft(cleaned);
    if (!cleaned) return;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed >= 1) {
      applyConfigUpdate((prev) => ({
        ...prev,
        maxDailyTrades: { ...prev.maxDailyTrades, enabled: true, limit: parsed },
      }));
    }
  };

  const handleMaxTradesBlur = () => {
    const parsed = Number(maxTradesDraft);
    const safeVal = Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : config.maxDailyTrades.limit;
    setMaxTradesDraft(String(safeVal));
    applyConfigUpdate((prev) => ({
      ...prev,
      maxDailyTrades: { ...prev.maxDailyTrades, limit: safeVal },
    }));
  };

  const handleSetMaxTradesPreset = (limit: number) => {
    setMaxTradesDraft(String(limit));
    applyConfigUpdate((prev) => ({
      ...prev,
      maxDailyTrades: { enabled: true, limit },
    }));
  };

  const handleResetCounter = () => {
    const res = armorStore.resetTodayCounter();
    if (!res.ok) {
      toast.error(res.error || "Cannot reset while Time-Lock is active.");
      return;
    }
    toast.success("Today's trade counter reset to 0.");
  };

  const handleEngageTimeLock = (ms: number, label: string) => {
    armorStore.engageTimeLock(ms);
    setNowMs(Date.now());
    toast.success(`Zero-Override Time-Lock engaged for ${label}.`);
  };

  const tradesPct = config.maxDailyTrades.enabled
    ? Math.min(100, Math.round((ledger.tradesUsed / Math.max(1, config.maxDailyTrades.limit)) * 100))
    : 0;
  const tradesCapReached =
    config.maxDailyTrades.enabled && ledger.tradesUsed >= config.maxDailyTrades.limit;

  return (
    <div className="w-full min-h-[calc(100vh-110px)] bg-[#F4F6FA] dark:bg-[#0A0E17] text-slate-900 dark:text-slate-100">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-[#0B429C]/10 dark:bg-blue-500/15 border border-[#0B429C]/25 dark:border-blue-400/30 flex items-center justify-center text-[#0B429C] dark:text-blue-400">
                <Shield className="w-4 h-4" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Impulse Armor · Pre-Trade Risk Engine
              </h1>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Enforces hard order-entry locks directly inside the execution terminal. Session:{" "}
              <span className="font-mono text-slate-800 dark:text-slate-200">{snap.accountLabel}</span>{" "}
              · UTC Date:{" "}
              <span className="font-mono text-slate-800 dark:text-slate-200">{ledger.dateKey}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetCounter}
              disabled={timeLocked}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121824] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#192130] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Today&apos;s Counter
            </button>
            <button
              type="button"
              onClick={() => onNavigate("/trading")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#0B429C] hover:bg-[#093680] text-white transition-colors whitespace-nowrap"
            >
              Open Trading Terminal
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 4-Column Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-4">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Trades Used Today</span>
              <span
                className={`font-mono text-[10px] font-semibold uppercase ${
                  tradesCapReached
                    ? "text-red-600 dark:text-red-400"
                    : "text-emerald-700 dark:text-emerald-400"
                }`}
              >
                {config.maxDailyTrades.enabled ? (tradesCapReached ? "LOCKED" : "ACTIVE") : "OFF"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                {ledger.tradesUsed}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                / {config.maxDailyTrades.enabled ? config.maxDailyTrades.limit : "∞"}
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  tradesCapReached ? "bg-red-600 dark:bg-red-500" : "bg-[#0B429C] dark:bg-blue-500"
                }`}
                style={{ width: `${config.maxDailyTrades.enabled ? tradesPct : 0}%` }}
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-4">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Armed Rules</span>
              <span className="font-mono text-[10px] uppercase text-[#0B429C] dark:text-blue-400">
                {armedCount} / 7
              </span>
            </div>
            <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
              {armedCount}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Open Positions:{" "}
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {openPositionsCount}
              </span>
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-4">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Account Equity &amp; Daily PnL</span>
              <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                USDC
              </span>
            </div>
            <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
              ${liveEquity.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p
              className={`mt-1.5 font-mono tabular-nums text-[11px] font-medium ${
                liveDailyPnl > 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : liveDailyPnl < 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {liveDailyPnl >= 0 ? "+" : ""}${liveDailyPnl.toFixed(2)}
              {liveDailyPnlPct !== null
                ? ` (${liveDailyPnlPct >= 0 ? "+" : ""}${liveDailyPnlPct.toFixed(2)}%)`
                : ""}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-4">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Zero-Override Lock</span>
              {timeLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>
            <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
              {timeLocked && config.lockUntil
                ? formatCountdown(config.lockUntil - nowMs)
                : "Unlocked"}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {timeLocked
                ? "Rules cannot be loosened until expiry."
                : "Editable. Lock anytime to prevent tilt edits."}
            </p>
          </div>
        </div>

        {/* Featured Primary Rule: Max Daily Trades */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0B429C] dark:text-blue-400">
                  Rule 01 · Primary Gate
                </span>
                {tradesCapReached ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-red-700 dark:text-red-300">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Order Entry Disabled ({ledger.tradesUsed}/{config.maxDailyTrades.limit})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {config.maxDailyTrades.enabled
                      ? `${Math.max(0, config.maxDailyTrades.limit - ledger.tradesUsed)} trade(s) remaining today`
                      : "Gate disabled"}
                  </span>
                )}
              </div>

              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Max Daily Trades Limit
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Set the exact number of trades permitted per UTC day (for example{" "}
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">1</span>
                ). Once that count executes, the Buy / Sell button in the Trading terminal disables
                automatically until 00:00 UTC.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <div className="flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131F] px-3 py-2">
                <label
                  htmlFor="armor-max-trades-input"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  Max Trades
                </label>
                <input
                  id="armor-max-trades-input"
                  type="text"
                  inputMode="numeric"
                  value={maxTradesDraft}
                  onChange={(e) => handleMaxTradesInput(e.target.value)}
                  onBlur={handleMaxTradesBlur}
                  className="w-20 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#121824] px-2.5 py-1.5 text-center font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0B429C]/40"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {MAX_TRADE_PRESETS.map((preset) => {
                  const selected =
                    config.maxDailyTrades.enabled && config.maxDailyTrades.limit === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSetMaxTradesPreset(preset)}
                      className={`px-2.5 py-2 rounded-md font-mono text-xs font-semibold border transition-colors whitespace-nowrap ${
                        selected
                          ? "bg-[#0B429C] border-[#0B429C] text-white"
                          : "bg-white dark:bg-[#0D131F] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#192130]"
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={config.maxDailyTrades.enabled}
                onClick={() =>
                  applyConfigUpdate((prev) => ({
                    ...prev,
                    maxDailyTrades: {
                      ...prev.maxDailyTrades,
                      enabled: !prev.maxDailyTrades.enabled,
                    },
                  }))
                }
                className={`px-3 py-2 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                  config.maxDailyTrades.enabled
                    ? "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
                    : "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#0D131F] text-slate-600 dark:text-slate-400"
                }`}
              >
                {config.maxDailyTrades.enabled ? "Enabled" : "Disabled"}
              </button>
            </div>
          </div>
        </section>

        {/* Secondary Discipline Rules Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {/* Rule 02: Max Leverage */}
          <RuleCard
            code="Rule 02"
            title="Max Leverage Cap"
            description="Blocks orders when effective symbol or estimated leverage exceeds your cap."
            enabled={config.maxLeverage.enabled}
            onToggle={() =>
              applyConfigUpdate((prev) => ({
                ...prev,
                maxLeverage: { ...prev.maxLeverage, enabled: !prev.maxLeverage.enabled },
              }))
            }
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs text-slate-600 dark:text-slate-400">Cap (x)</label>
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                value={config.maxLeverage.max}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 1) {
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      maxLeverage: { ...prev.maxLeverage, max: val },
                    }));
                  }
                }}
                className="w-24 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1.5 text-right font-mono tabular-nums text-xs font-semibold"
              />
            </div>
          </RuleCard>

          {/* Rule 03: Mandatory Stop-Loss */}
          <RuleCard
            code="Rule 03"
            title="Mandatory Stop-Loss"
            description="Requires a valid TP/SL Stop-Loss trigger price on every opening order."
            enabled={config.requireStopLoss.enabled}
            onToggle={() =>
              applyConfigUpdate((prev) => ({
                ...prev,
                requireStopLoss: { enabled: !prev.requireStopLoss.enabled },
              }))
            }
          >
            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
              {config.requireStopLoss.enabled
                ? "Validates SL side vs entry/mark price"
                : "Enable to enforce SL before order entry"}
            </div>
          </RuleCard>

          {/* Rule 04: Max Risk Per Trade % */}
          <RuleCard
            code="Rule 04"
            title="Max Risk Per Trade (%)"
            description="Caps stop-loss risk distance × quantity as a percentage of account equity."
            enabled={config.maxRiskPerTradePct.enabled}
            onToggle={() =>
              applyConfigUpdate((prev) => ({
                ...prev,
                maxRiskPerTradePct: {
                  ...prev.maxRiskPerTradePct,
                  enabled: !prev.maxRiskPerTradePct.enabled,
                },
              }))
            }
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs text-slate-600 dark:text-slate-400">Max Risk %</label>
              <input
                type="number"
                min={0.1}
                max={100}
                step={0.25}
                value={config.maxRiskPerTradePct.maxPct}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 0.1) {
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      maxRiskPerTradePct: { ...prev.maxRiskPerTradePct, maxPct: val },
                    }));
                  }
                }}
                className="w-24 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1.5 text-right font-mono tabular-nums text-xs font-semibold"
              />
            </div>
          </RuleCard>

          {/* Rule 05: Daily Loss Limit % */}
          <RuleCard
            code="Rule 05"
            title="Daily Loss Limit (%)"
            description="Locks new entries if today's realized + unrealized drawdown hits threshold."
            enabled={config.dailyLossLimitPct.enabled}
            onToggle={() =>
              applyConfigUpdate((prev) => ({
                ...prev,
                dailyLossLimitPct: {
                  ...prev.dailyLossLimitPct,
                  enabled: !prev.dailyLossLimitPct.enabled,
                },
              }))
            }
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs text-slate-600 dark:text-slate-400">Max Drawdown %</label>
              <input
                type="number"
                min={0.1}
                max={100}
                step={0.5}
                value={config.dailyLossLimitPct.maxPct}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 0.1) {
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      dailyLossLimitPct: { ...prev.dailyLossLimitPct, maxPct: val },
                    }));
                  }
                }}
                className="w-24 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1.5 text-right font-mono tabular-nums text-xs font-semibold"
              />
            </div>
          </RuleCard>

          {/* Rule 06: Max Open Positions */}
          <RuleCard
            code="Rule 06"
            title="Max Open Positions"
            description="Prevents opening additional markets once concurrent open positions hit cap."
            enabled={config.maxOpenPositions.enabled}
            onToggle={() =>
              applyConfigUpdate((prev) => ({
                ...prev,
                maxOpenPositions: {
                  ...prev.maxOpenPositions,
                  enabled: !prev.maxOpenPositions.enabled,
                },
              }))
            }
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs text-slate-600 dark:text-slate-400">
                Limit (Live: {openPositionsCount})
              </label>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={config.maxOpenPositions.max}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 1) {
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      maxOpenPositions: { ...prev.maxOpenPositions, max: val },
                    }));
                  }
                }}
                className="w-24 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1.5 text-right font-mono tabular-nums text-xs font-semibold"
              />
            </div>
          </RuleCard>

          {/* Rule 07: Consecutive-Loss Cooldown */}
          <RuleCard
            code="Rule 07"
            title="Loss-Streak Cooldown"
            description="Enforces a mandatory cooling-off lock after consecutive losing trades."
            enabled={config.lossCooldown.enabled}
            onToggle={() =>
              applyConfigUpdate((prev) => ({
                ...prev,
                lossCooldown: { ...prev.lossCooldown, enabled: !prev.lossCooldown.enabled },
              }))
            }
          >
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                  After Losses
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={config.lossCooldown.afterLosses}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 1) {
                      applyConfigUpdate((prev) => ({
                        ...prev,
                        lossCooldown: { ...prev.lossCooldown, afterLosses: val },
                      }));
                    }
                  }}
                  className="w-full rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                  Minutes
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={config.lossCooldown.minutes}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 1) {
                      applyConfigUpdate((prev) => ({
                        ...prev,
                        lossCooldown: { ...prev.lossCooldown, minutes: val },
                      }));
                    }
                  }}
                  className="w-full rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                />
              </div>
            </div>
          </RuleCard>
        </section>

        {/* Safe-Exit & Zero-Override Time-Lock Row */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-4 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Safe-Exit Reduce-Only Exception
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Keep open-position closing safe: orders marked{" "}
                <span className="font-mono text-slate-800 dark:text-slate-200">reduce_only</span>{" "}
                bypass daily caps so you are never trapped in a live position.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.allowReduceOnlyExit}
              onClick={() =>
                applyConfigUpdate((prev) => ({
                  ...prev,
                  allowReduceOnlyExit: !prev.allowReduceOnlyExit,
                }))
              }
              className={`px-3 py-1.5 rounded-md text-xs font-semibold border shrink-0 transition-colors ${
                config.allowReduceOnlyExit
                  ? "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
                  : "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#0D131F] text-slate-600 dark:text-slate-400"
              }`}
            >
              {config.allowReduceOnlyExit ? "Allowed" : "Strict"}
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Zero-Override Time-Lock
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Freeze current rules so limits cannot be raised or disabled during the session.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {LOCK_DURATIONS.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => handleEngageTimeLock(d.ms, d.label)}
                  className="px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors whitespace-nowrap"
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Today's Guarded Trade Log */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Today&apos;s Guarded Order Ledger ({ledger.dateKey} UTC)
            </h3>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {ledger.tradeLog.length} recorded
            </span>
          </div>

          {ledger.tradeLog.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No orders executed under Armor yet today. Place a trade in the Trading terminal to
              populate this audit log.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#0D131F] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Time (UTC)</th>
                    <th className="px-4 py-2.5 font-medium">Market</th>
                    <th className="px-4 py-2.5 font-medium">Side</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium text-right">Qty</th>
                    <th className="px-4 py-2.5 font-medium text-right">Price</th>
                    <th className="px-4 py-2.5 font-medium text-right">Lev</th>
                    <th className="px-4 py-2.5 font-medium">SL</th>
                    <th className="px-4 py-2.5 font-medium text-right">Classification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 font-mono tabular-nums">
                  {ledger.tradeLog.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-[#192130]/50"
                    >
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {formatUtcTime(entry.timestamp)}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {entry.symbol}
                      </td>
                      <td
                        className={`px-4 py-2.5 font-semibold ${
                          entry.side === "BUY"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {entry.side}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {entry.orderType}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-900 dark:text-slate-100">
                        {entry.quantity}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-700 dark:text-slate-300">
                        {entry.price !== null ? entry.price : "MKT"}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-700 dark:text-slate-300">
                        {entry.leverage !== null ? `${entry.leverage.toFixed(1)}x` : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                        {entry.hasStopLoss ? "YES" : "NO"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={
                            entry.status === "REDUCE_ONLY"
                              ? "text-amber-700 dark:text-amber-300"
                              : "text-[#0B429C] dark:text-blue-400"
                          }
                        >
                          {entry.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

interface RuleCardProps {
  code: string;
  title: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const RuleCard: React.FC<RuleCardProps> = ({
  code,
  title,
  description,
  enabled,
  onToggle,
  children,
}) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-4 flex flex-col justify-between gap-3">
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {code}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={onToggle}
          className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
            enabled
              ? "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
              : "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#0D131F] text-slate-600 dark:text-slate-400"
          }`}
        >
          {enabled ? "On" : "Off"}
        </button>
      </div>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">{title}</h3>
      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">{description}</p>
    </div>

    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">{children}</div>
  </div>
);
