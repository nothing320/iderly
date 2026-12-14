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
  Activity,
  ArrowRight,
  Clock,
  Flame,
  Gauge,
  Layers,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Snowflake,
  Target,
  Terminal,
  TrendingDown,
  Unlock,
} from "lucide-react";
import type { DexNetworkId } from "../config/dexConfig";
import {
  armorStore,
  getMsUntilUtcReset,
  getUtcDateKey,
  isTimeLockActive,
  useArmorStore,
} from "../armor/armorStore";

interface ArmorWorkspaceProps {
  onNavigate: (route: string) => void;
}

const MAX_TRADE_PRESETS = [1, 2, 3, 5, 10] as const;

const LOCK_DURATIONS = [
  { label: "1H", fullLabel: "1 Hour", ms: 1 * 60 * 60 * 1000 },
  { label: "4H", fullLabel: "4 Hours", ms: 4 * 60 * 60 * 1000 },
  { label: "12H", fullLabel: "12 Hours", ms: 12 * 60 * 60 * 1000 },
  { label: "24H", fullLabel: "24 Hours", ms: 24 * 60 * 60 * 1000 },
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
  const [ledgerFilter, setLedgerFilter] = useState<"ALL" | "EXECUTED" | "REDUCE_ONLY">("ALL");

  useEffect(() => {
    setMaxTradesDraft(String(config.maxDailyTrades.limit));
  }, [config.maxDailyTrades.limit]);

  useEffect(() => {
    const resolvedNet: DexNetworkId = networkId === "mainnet" ? "mainnet" : "testnet";
    armorStore.setIdentity(resolvedNet, account?.accountId, state.address);
  }, [networkId, account?.accountId, state.address]);

  const timeLocked = isTimeLockActive(config, nowMs);

  // Live 1s clock for UTC daily reset countdown, Time-Lock countdown, and Cooldown timer
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      if (timeLocked || evaluation.cooldownRemainingSec > 0) {
        armorStore.refreshTick();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [timeLocked, evaluation.cooldownRemainingSec]);

  const openPositionsCount = useMemo(
    () => (positionRows ?? []).filter((row) => Math.abs(Number(row.position_qty ?? 0)) > 0).length,
    [positionRows],
  );

  const dailyRealizedPnl = useMemo(() => {
    if (!Array.isArray(dailyStats) || dailyStats.length === 0) return 0;
    const entry =
      dailyStats.find((d) => String(d?.date ?? "").startsWith(todayKey)) ?? dailyStats[0];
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
    const safeVal =
      Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : config.maxDailyTrades.limit;
    setMaxTradesDraft(String(safeVal));
    applyConfigUpdate((prev) => ({
      ...prev,
      maxDailyTrades: { ...prev.maxDailyTrades, limit: safeVal },
    }));
  };

  const handleStepMaxTrades = (delta: number) => {
    const next = Math.max(1, Math.min(500, config.maxDailyTrades.limit + delta));
    setMaxTradesDraft(String(next));
    applyConfigUpdate((prev) => ({
      ...prev,
      maxDailyTrades: { enabled: true, limit: next },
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

  const handleEngageTimeLock = (ms: number, fullLabel: string) => {
    armorStore.engageTimeLock(ms);
    setNowMs(Date.now());
    toast.success(`Zero-Override Time-Lock engaged for ${fullLabel}.`);
  };

  const handleToggleFreeze = () => {
    const res = armorStore.toggleSessionFreeze();
    if (!res.ok) {
      toast.error(res.error || "Cannot unfreeze while Time-Lock is active.");
      return;
    }
    if (res.frozen) {
      toast.error("Session frozen: Buy & Sell disabled until 00:00 UTC.");
    } else {
      toast.success("Manual session freeze cleared.");
    }
  };

  const tradesPct = config.maxDailyTrades.enabled
    ? Math.min(100, Math.round((ledger.tradesUsed / Math.max(1, config.maxDailyTrades.limit)) * 100))
    : 0;
  const tradesCapReached =
    config.maxDailyTrades.enabled && ledger.tradesUsed >= config.maxDailyTrades.limit;
  const bothSidesLocked = ledger.manualFrozen || evaluation.hardLocked || tradesCapReached;
  const utcResetCountdown = formatCountdown(getMsUntilUtcReset(nowMs));

  const filteredLog = useMemo(() => {
    if (ledgerFilter === "ALL") return ledger.tradeLog;
    return ledger.tradeLog.filter((item) => item.status === ledgerFilter);
  }, [ledger.tradeLog, ledgerFilter]);

  const lossRatio =
    liveDailyPnlPct !== null && liveDailyPnlPct < 0 && config.dailyLossLimitPct.maxPct > 0
      ? Math.min(100, (Math.abs(liveDailyPnlPct) / config.dailyLossLimitPct.maxPct) * 100)
      : 0;

  return (
    <div className="w-full min-h-[calc(100vh-110px)] bg-[#F4F6FA] dark:bg-[#0A0E17] text-slate-900 dark:text-slate-100">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Institutional Command Hero */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111723] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                  bothSidesLocked
                    ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-500/40 text-red-600 dark:text-red-400"
                    : "bg-[#0B429C]/10 dark:bg-blue-500/15 border-[#0B429C]/25 dark:border-blue-400/30 text-[#0B429C] dark:text-blue-400"
                }`}
              >
                {bothSidesLocked ? <Lock className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                    Impulse Armor Risk Engine
                  </h1>
                  <span
                    className={`font-mono text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${
                      ledger.manualFrozen
                        ? "border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
                        : bothSidesLocked
                          ? "border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300"
                          : "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
                    }`}
                  >
                    {ledger.manualFrozen
                      ? "SESSION FROZEN"
                      : bothSidesLocked
                        ? "EXECUTION LOCKED"
                        : "ARMED · MONITORING"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Account:{" "}
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {snap.accountLabel}
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Network:{" "}
                    <span className="font-mono uppercase text-slate-800 dark:text-slate-200">
                      {snap.networkId}
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#0B429C] dark:text-blue-400" />
                    UTC Reset in{" "}
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {utcResetCountdown}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleFreeze}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                  ledger.manualFrozen
                    ? "border-amber-400 dark:border-amber-500/60 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70"
                    : "border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D131F] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#192130]"
                }`}
              >
                <Snowflake className="w-3.5 h-3.5" />
                {ledger.manualFrozen ? "Unfreeze Session" : "Freeze Trading"}
              </button>

              <button
                type="button"
                onClick={handleResetCounter}
                disabled={timeLocked}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D131F] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#192130] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Today
              </button>

              <button
                type="button"
                onClick={() => onNavigate("/trading")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold bg-[#0B429C] hover:bg-[#093680] text-white transition-colors whitespace-nowrap shadow-xs"
              >
                <Terminal className="w-3.5 h-3.5" />
                Launch Terminal
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 4-Cell Integrated Telemetry Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50/70 dark:bg-[#0D131F]/70">
            <div className="p-4">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Daily Trade Quota</span>
                <span
                  className={`font-mono text-[10px] font-semibold uppercase ${
                    tradesCapReached
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {config.maxDailyTrades.enabled ? (tradesCapReached ? "CAP HIT" : "OPEN") : "OFF"}
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  {ledger.tradesUsed}
                </span>
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  / {config.maxDailyTrades.enabled ? config.maxDailyTrades.limit : "∞"}
                </span>
              </div>
              {/* Segmented Quota Slots when <= 12, else continuous meter */}
              {config.maxDailyTrades.enabled && config.maxDailyTrades.limit <= 12 ? (
                <div className="mt-2.5 flex items-center gap-1">
                  {Array.from({ length: config.maxDailyTrades.limit }).map((_, idx) => {
                    const filled = idx < ledger.tradesUsed;
                    return (
                      <div
                        key={idx}
                        className={`h-1.5 flex-1 rounded-xs transition-colors ${
                          filled
                            ? tradesCapReached
                              ? "bg-red-600 dark:bg-red-500"
                              : "bg-[#0B429C] dark:bg-blue-500"
                            : "bg-slate-200 dark:bg-slate-800"
                        }`}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2.5 h-1.5 w-full rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      tradesCapReached
                        ? "bg-red-600 dark:bg-red-500"
                        : "bg-[#0B429C] dark:bg-blue-500"
                    }`}
                    style={{ width: `${config.maxDailyTrades.enabled ? tradesPct : 0}%` }}
                  />
                </div>
              )}
            </div>

            <div className="p-4">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Account Equity</span>
                <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                  USDC
                </span>
              </div>
              <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                $
                {liveEquity.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Open Positions:{" "}
                <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                  {openPositionsCount}
                </span>
              </p>
            </div>

            <div className="p-4">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Daily Net PnL</span>
                <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                  {todayKey}
                </span>
              </div>
              <div
                className={`mt-1.5 font-mono tabular-nums text-2xl font-semibold ${
                  liveDailyPnl > 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : liveDailyPnl < 0
                      ? "text-red-600 dark:text-red-400"
                      : "text-slate-900 dark:text-slate-50"
                }`}
              >
                {liveDailyPnl >= 0 ? "+" : ""}${liveDailyPnl.toFixed(2)}
              </div>
              <p className="mt-1.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {liveDailyPnlPct !== null
                  ? `${liveDailyPnlPct >= 0 ? "+" : ""}${liveDailyPnlPct.toFixed(2)}% of equity`
                  : "No live equity"}
              </p>
            </div>

            <div className="p-4">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Active Rule Guards</span>
                {timeLocked ? (
                  <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 text-slate-400" />
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  {armedCount}
                </span>
                <span className="text-sm text-slate-500 dark:text-slate-400">/ 7 armed</span>
              </div>
              <p className="mt-1.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {timeLocked && config.lockUntil
                  ? `Locked ${formatCountdown(config.lockUntil - nowMs)}`
                  : "Time-Lock: Unlocked"}
              </p>
            </div>
          </div>
        </section>

        {/* Primary Enforcement Desk: 7/5 Asymmetric Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 7 Columns: Rule 01 + Buy/Sell Gate Matrix */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111723] p-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#0B429C]/10 dark:bg-blue-500/15 text-[#0B429C] dark:text-blue-400">
                      Rule 01 · Primary Gate
                    </span>
                    {tradesCapReached ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-red-600 dark:text-red-400">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Buy &amp; Sell Disabled ({ledger.tradesUsed}/{config.maxDailyTrades.limit})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {config.maxDailyTrades.enabled
                          ? `${Math.max(0, config.maxDailyTrades.limit - ledger.tradesUsed)} execution(s) remaining`
                          : "Gate disabled"}
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    Max Daily Trades Limit
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Set the exact daily trade cap (e.g.,{" "}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      1
                    </span>
                    ). As soon as that count fills,{" "}
                    <strong className="font-semibold text-slate-800 dark:text-slate-200">
                      both Buy and Sell
                    </strong>{" "}
                    order buttons disable simultaneously until 00:00 UTC.
                  </p>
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
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold border shrink-0 transition-colors ${
                    config.maxDailyTrades.enabled
                      ? "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
                      : "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#0D131F] text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {config.maxDailyTrades.enabled ? "Enabled" : "Disabled"}
                </button>
              </div>

              {/* Stepper + Presets Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] p-3.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300 mr-1">
                    Daily Cap
                  </span>
                  <button
                    type="button"
                    aria-label="Decrease max daily trades"
                    onClick={() => handleStepMaxTrades(-1)}
                    className="w-8 h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141C2B] hover:bg-slate-100 dark:hover:bg-[#1B2538] inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    id="armor-max-trades-input"
                    type="text"
                    inputMode="numeric"
                    value={maxTradesDraft}
                    onChange={(e) => handleMaxTradesInput(e.target.value)}
                    onBlur={handleMaxTradesBlur}
                    className="w-16 h-8 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#111723] px-2 text-center font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0B429C]/40"
                  />
                  <button
                    type="button"
                    aria-label="Increase max daily trades"
                    onClick={() => handleStepMaxTrades(1)}
                    className="w-8 h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141C2B] hover:bg-slate-100 dark:hover:bg-[#1B2538] inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {MAX_TRADE_PRESETS.map((preset) => {
                    const selected =
                      config.maxDailyTrades.enabled && config.maxDailyTrades.limit === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleSetMaxTradesPreset(preset)}
                        className={`px-3 py-1.5 rounded-md font-mono text-xs font-semibold border transition-colors whitespace-nowrap ${
                          selected
                            ? "bg-[#0B429C] border-[#0B429C] text-white"
                            : "bg-white dark:bg-[#141C2B] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B2538]"
                        }`}
                      >
                        {preset} {preset === 1 ? "Trade" : "Trades"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Dual-Side Execution Gate Telemetry */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div
                className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between ${
                  bothSidesLocked
                    ? "border-red-200 dark:border-red-500/35 bg-red-50/70 dark:bg-red-950/25"
                    : "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    BUY / LONG Gate
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase ${
                    bothSidesLocked
                      ? "text-red-700 dark:text-red-300"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {bothSidesLocked ? (
                    <>
                      <Lock className="w-3 h-3" /> DISABLED
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3 h-3" /> OPEN
                    </>
                  )}
                </span>
              </div>

              <div
                className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between ${
                  bothSidesLocked
                    ? "border-red-200 dark:border-red-500/35 bg-red-50/70 dark:bg-red-950/25"
                    : "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    SELL / SHORT Gate
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase ${
                    bothSidesLocked
                      ? "text-red-700 dark:text-red-300"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {bothSidesLocked ? (
                    <>
                      <Lock className="w-3 h-3" /> DISABLED
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3 h-3" /> OPEN
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Commitment Vault + Strict Exit Policy */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111723] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Zero-Override Commitment Lock
                  </h2>
                </div>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    timeLocked
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {timeLocked && config.lockUntil
                    ? formatCountdown(config.lockUntil - nowMs)
                    : "UNLOCKED"}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Lock your rules against impulse edits. While active, limits cannot be increased,
                rules cannot be disabled, and today&apos;s counter cannot be reset.
              </p>

              <div className="grid grid-cols-4 gap-2">
                {LOCK_DURATIONS.map((d) => (
                  <button
                    key={d.label}
                    type="button"
                    onClick={() => handleEngageTimeLock(d.ms, d.fullLabel)}
                    className="py-2 rounded-md text-xs font-mono font-semibold border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors"
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3.5 border-t border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Strict Dual-Side Lock Policy
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {config.allowReduceOnlyExit
                    ? "Reduce-Only Bypass ON: orders with Orderly's Reduce-Only box checked can still close positions."
                    : "Strict Full Lock ON: once limit hits, BOTH Buy & Sell disable in Order Entry (close positions from the Positions table)."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!config.allowReduceOnlyExit}
                onClick={() =>
                  applyConfigUpdate((prev) => ({
                    ...prev,
                    allowReduceOnlyExit: !prev.allowReduceOnlyExit,
                  }))
                }
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold border shrink-0 transition-colors whitespace-nowrap ${
                  !config.allowReduceOnlyExit
                    ? "border-[#0B429C]/40 dark:border-blue-500/40 bg-[#0B429C]/10 dark:bg-blue-500/15 text-[#0B429C] dark:text-blue-300"
                    : "border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
                }`}
              >
                {!config.allowReduceOnlyExit ? "Strict Lock" : "RO Bypass"}
              </button>
            </div>
          </div>
        </section>

        {/* 6-Rule Institutional Risk Matrix */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Pre-Trade Risk Matrix
            </h2>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Enforced synchronously inside Orderly Order Entry
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {/* Rule 02: Max Leverage */}
            <RuleCard
              code="02"
              icon={<Gauge className="w-4 h-4" />}
              title="Max Leverage Cap"
              description="Blocks entries when symbol or estimated leverage exceeds your threshold."
              enabled={config.maxLeverage.enabled}
              onToggle={() =>
                applyConfigUpdate((prev) => ({
                  ...prev,
                  maxLeverage: { ...prev.maxLeverage, enabled: !prev.maxLeverage.enabled },
                }))
              }
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs text-slate-600 dark:text-slate-400">Ceiling (x)</label>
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
                    className="w-24 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                  />
                </div>
                <div className="h-1 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-[#0B429C] dark:bg-blue-500"
                    style={{ width: `${Math.min(100, config.maxLeverage.max * 2)}%` }}
                  />
                </div>
              </div>
            </RuleCard>

            {/* Rule 03: Mandatory Stop-Loss */}
            <RuleCard
              code="03"
              icon={<Target className="w-4 h-4" />}
              title="Mandatory Stop-Loss"
              description="Requires a valid Stop-Loss trigger price on the right side of entry/mark."
              enabled={config.requireStopLoss.enabled}
              onToggle={() =>
                applyConfigUpdate((prev) => ({
                  ...prev,
                  requireStopLoss: { enabled: !prev.requireStopLoss.enabled },
                }))
              }
            >
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-slate-500 dark:text-slate-400">Validation</span>
                <span
                  className={
                    config.requireStopLoss.enabled
                      ? "text-emerald-700 dark:text-emerald-400 font-semibold"
                      : "text-slate-500 dark:text-slate-400"
                  }
                >
                  {config.requireStopLoss.enabled ? "SL Required" : "Optional"}
                </span>
              </div>
            </RuleCard>

            {/* Rule 04: Max Risk Per Trade % */}
            <RuleCard
              code="04"
              icon={<Activity className="w-4 h-4" />}
              title="Max Risk Per Trade (%)"
              description="Caps |Entry − SL| × Qty as a percentage of total account collateral."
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
                <label className="text-xs text-slate-600 dark:text-slate-400">Max Equity %</label>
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
                  className="w-24 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                />
              </div>
            </RuleCard>

            {/* Rule 05: Daily Loss Limit % */}
            <RuleCard
              code="05"
              icon={<TrendingDown className="w-4 h-4" />}
              title="Daily Loss Limit (%)"
              description="Hard-locks Buy & Sell once realized + floating drawdown hits threshold."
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
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Drawdown Cap %
                  </label>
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
                    className="w-24 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                  />
                </div>
                <div className="h-1 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      lossRatio >= 85
                        ? "bg-red-600 dark:bg-red-500"
                        : lossRatio >= 50
                          ? "bg-amber-600 dark:bg-amber-500"
                          : "bg-emerald-600 dark:bg-emerald-500"
                    }`}
                    style={{ width: `${lossRatio}%` }}
                  />
                </div>
              </div>
            </RuleCard>

            {/* Rule 06: Max Open Positions */}
            <RuleCard
              code="06"
              icon={<Layers className="w-4 h-4" />}
              title="Max Open Positions"
              description="Prevents opening new markets when concurrent open positions hit cap."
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
                <label className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                  Live: {openPositionsCount} / {config.maxOpenPositions.max}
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
                  className="w-24 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2.5 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                />
              </div>
            </RuleCard>

            {/* Rule 07: Consecutive-Loss Cooldown */}
            <RuleCard
              code="07"
              icon={<Flame className="w-4 h-4" />}
              title="Loss-Streak Cooldown"
              description="Triggers a timed execution lock after consecutive losing trades."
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
                    className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                    Cooldown (min)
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
                    className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0D131F] px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold"
                  />
                </div>
              </div>
            </RuleCard>
          </div>
        </section>

        {/* Guarded Order Audit Ledger */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111723] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Today&apos;s Guarded Order Ledger
              </h3>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {ledger.dateKey} UTC · {filteredLog.length} shown
              </span>
            </div>

            <div className="inline-flex items-center gap-1 p-0.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F]">
              {(["ALL", "EXECUTED", "REDUCE_ONLY"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setLedgerFilter(tab)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-medium transition-colors ${
                    ledgerFilter === tab
                      ? "bg-white dark:bg-[#192130] text-slate-900 dark:text-slate-100 shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {tab === "ALL" ? "All" : tab === "EXECUTED" ? "Counted" : "Reduce-Only"}
                </button>
              ))}
            </div>
          </div>

          {filteredLog.length === 0 ? (
            <div className="px-4 py-9 text-center space-y-1.5">
              <ShieldOff className="w-5 h-5 mx-auto text-slate-400" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No orders recorded in this filter yet today. Execute a trade in the Trading
                terminal to audit enforcement live.
              </p>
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
                    <th className="px-4 py-2.5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80 font-mono tabular-nums">
                  {filteredLog.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-[#192130]/50"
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
                              : "text-[#0B429C] dark:text-blue-400 font-semibold"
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
  icon: React.ReactNode;
  title: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const RuleCard: React.FC<RuleCardProps> = ({
  code,
  icon,
  title,
  description,
  enabled,
  onToggle,
  children,
}) => (
  <div
    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
      enabled
        ? "border-[#0B429C]/35 dark:border-blue-500/35 bg-white dark:bg-[#111723]"
        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111723] hover:border-slate-300 dark:hover:border-slate-700"
    }`}
  >
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`w-7 h-7 rounded-md border flex items-center justify-center ${
              enabled
                ? "bg-[#0B429C]/10 dark:bg-blue-500/15 border-[#0B429C]/25 dark:border-blue-400/30 text-[#0B429C] dark:text-blue-400"
                : "bg-slate-50 dark:bg-[#0D131F] border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"
            }`}
          >
            {icon}
          </div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Rule {code}
          </span>
        </div>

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
          {enabled ? "Armed" : "Off"}
        </button>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">{title}</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {description}
        </p>
      </div>
    </div>

    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80">{children}</div>
  </div>
);
