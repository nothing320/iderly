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
  Filter,
  Flame,
  Gauge,
  Layers,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Scale,
  ShieldCheck,
  ShieldOff,
  Snowflake,
  Terminal,
  TrendingDown,
  Unlock,
} from "lucide-react";
import type { DexNetworkId } from "../config/dexConfig";
import { DexBrandMark } from "./DexBrandLogo";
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
const LOT_SIZE_PRESETS = [0.01, 0.05, 0.1, 0.5, 1] as const;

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
  const [lotDraft, setLotDraft] = useState(() => String(config.maxLotSize.maxLot));
  const [selectedLockIdx, setSelectedLockIdx] = useState<number>(1); // default 4H
  const [ledgerFilter, setLedgerFilter] = useState<"ALL" | "EXECUTED" | "REDUCE_ONLY">("ALL");

  useEffect(() => {
    setMaxTradesDraft(String(config.maxDailyTrades.limit));
  }, [config.maxDailyTrades.limit]);

  useEffect(() => {
    setLotDraft(String(config.maxLotSize.maxLot));
  }, [config.maxLotSize.maxLot]);

  useEffect(() => {
    const resolvedNet: DexNetworkId = networkId === "mainnet" ? "mainnet" : "testnet";
    armorStore.setIdentity(resolvedNet, account?.accountId, state.address);
  }, [networkId, account?.accountId, state.address]);

  const timeLocked = isTimeLockActive(config, nowMs);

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
    if (config.maxLotSize.enabled) count += 1;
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

  const handleLotInput = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    setLotDraft(cleaned);
    const parsed = Number(cleaned);
    if (cleaned && Number.isFinite(parsed) && parsed > 0) {
      applyConfigUpdate((prev) => ({
        ...prev,
        maxLotSize: { ...prev.maxLotSize, enabled: true, maxLot: parsed },
      }));
    }
  };

  const handleLockLot = (explicitLot?: number) => {
    const targetVal = explicitLot ?? Number(lotDraft);
    if (!Number.isFinite(targetVal) || targetVal <= 0) {
      toast.error("Enter a valid lot size greater than 0.");
      return;
    }
    const res = armorStore.lockLotSize(targetVal);
    if (!res.ok) {
      toast.error(res.error || "Could not lock lot size.");
      return;
    }
    setLotDraft(String(res.maxLot));
    toast.success(`Max Lot Size locked at ${res.maxLot}. Orders above ${res.maxLot} will be blocked.`);
  };

  const handleUnlockLot = () => {
    const res = armorStore.unlockLotSize();
    if (!res.ok) {
      toast.error(res.error || "Lot Size cannot be unlocked during Time-Lock.");
      return;
    }
    toast.success("Lot Size unlocked for editing.");
  };

  const handleResetCounter = () => {
    const res = armorStore.resetTodayCounter();
    if (!res.ok) {
      toast.error(res.error || "Cannot reset while Time-Lock is active.");
      return;
    }
    toast.success("Today's trade counter reset to 0.");
  };

  const handleEngageSelectedTimeLock = () => {
    const chosen = LOCK_DURATIONS[selectedLockIdx] ?? LOCK_DURATIONS[1];
    armorStore.engageTimeLock(chosen.ms);
    setNowMs(Date.now());
    toast.success(`Zero-Override Commitment Lock armed for ${chosen.fullLabel}.`);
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
  const selectedLock = LOCK_DURATIONS[selectedLockIdx] ?? LOCK_DURATIONS[1];

  const filteredLog = useMemo(() => {
    if (ledgerFilter === "ALL") return ledger.tradeLog;
    return ledger.tradeLog.filter((item) => item.status === ledgerFilter);
  }, [ledger.tradeLog, ledgerFilter]);

  return (
    <div
      className="w-full min-h-[calc(100vh-110px)] bg-[#FAF8FF] dark:bg-[#11131A] text-[#1A1B23] dark:text-[#E2E1EC]"
      style={{ fontFamily: '"Instrument Sans", "Plus Jakarta Sans", sans-serif' }}
    >
      {/* Sub-header Bar */}
      <header className="bg-[#FAF8FF] dark:bg-[#11131A] border-b border-[#C4C5D6] dark:border-[#434654]">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] flex items-center justify-center shrink-0">
              <DexBrandMark className="w-6 h-6" />
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className="text-[20px] leading-[26px] font-semibold tracking-tight text-[#1A1B23] dark:text-[#E2E1EC] whitespace-nowrap"
                  style={{ fontFamily: '"Space Grotesk", sans-serif' }}
                >
                  Impulse Armour Risk Engine
                </h1>
                <span
                  role="status"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] leading-[16px] font-semibold whitespace-nowrap shrink-0 ${
                    ledger.manualFrozen
                      ? "bg-[#FFDAD6] dark:bg-[#93000A] text-[#93000A] dark:text-[#FFDAD6]"
                      : bothSidesLocked
                        ? "bg-[#FFDAD6] dark:bg-[#93000A] text-[#93000A] dark:text-[#FFDAD6]"
                        : "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      bothSidesLocked || ledger.manualFrozen ? "bg-[#BA1A1A] dark:bg-[#FFB4AB]" : "bg-[#0D6B4B] dark:bg-[#6EE7B7]"
                    }`}
                    aria-hidden="true"
                  />
                  {ledger.manualFrozen
                    ? "Session Frozen"
                    : bothSidesLocked
                      ? "Execution Locked"
                      : "Armed · Monitoring"}
                </span>
              </div>

              <div
                className="flex flex-wrap items-center gap-2 text-[12px] leading-[16px] text-[#434654] dark:text-[#C4C5D6] tabular-nums"
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                <span>Account: {snap.accountLabel}</span>
                <span aria-hidden="true">·</span>
                <span>Network: {snap.networkId.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#00329B] dark:text-[#B6C4FF]">
                  <Clock className="w-3.5 h-3.5" />
                  <span>UTC Reset in {utcResetCountdown}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleFreeze}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[14px] leading-[20px] font-semibold border transition-colors whitespace-nowrap ${
                ledger.manualFrozen
                  ? "bg-[#FFDAD6] dark:bg-[#93000A] text-[#93000A] dark:text-[#FFDAD6] border-[#BA1A1A] dark:border-[#FFB4AB]"
                  : "bg-white dark:bg-[#1A1B23] text-[#1A1B23] dark:text-[#E2E1EC] border-[#C4C5D6] dark:border-[#434654] hover:bg-[#FFDAD6] dark:hover:bg-[#93000A] hover:text-[#93000A] dark:hover:text-[#FFDAD6] hover:border-[#BA1A1A]"
              }`}
            >
              <Snowflake className="w-4 h-4" />
              <span>{ledger.manualFrozen ? "Unfreeze Session" : "Freeze Trading"}</span>
            </button>

            <button
              type="button"
              onClick={handleResetCounter}
              disabled={timeLocked}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-white dark:bg-[#1A1B23] text-[#1A1B23] dark:text-[#E2E1EC] border border-[#C4C5D6] dark:border-[#434654] px-4 py-2 text-[14px] leading-[20px] font-semibold whitespace-nowrap transition-colors hover:bg-[#F3F2FD] dark:hover:bg-[#282A31] hover:border-[#00329B] dark:hover:border-[#B6C4FF] disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Today</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("/trading")}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#00329B] hover:bg-[#1B49C2] dark:bg-[#1B49C2] dark:hover:bg-[#2A54CD] text-white px-5 py-2 text-[14px] leading-[20px] font-semibold whitespace-nowrap transition-colors"
            >
              <Terminal className="w-4 h-4" />
              <span>Launch Terminal</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 md:px-6 py-7 flex flex-col gap-7">
        {/* Account Telemetry KPI Strip */}
        <section
          aria-label="Account telemetry"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch"
        >
          {/* KPI 1: Daily Trade Quota */}
          <article className="h-full rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] p-5 flex flex-col justify-between gap-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] leading-[20px] font-semibold text-[#434654] dark:text-[#C4C5D6]">
                Daily Trade Quota
              </span>
              <span
                className={`text-[12px] leading-[16px] px-2.5 py-0.5 rounded-full border whitespace-nowrap ${
                  tradesCapReached
                    ? "bg-[#FFDAD6] dark:bg-[#93000A] text-[#93000A] dark:text-[#FFDAD6] border-[#BA1A1A]/40"
                    : config.maxDailyTrades.enabled
                      ? "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5] border-[#0D6B4B]/30"
                      : "bg-[#F3F2FD] dark:bg-[#1A1B23] text-[#434654] dark:text-[#C4C5D6] border-[#C4C5D6] dark:border-[#434654]"
                }`}
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                {config.maxDailyTrades.enabled ? (tradesCapReached ? "LOCKED" : "ARMED") : "OFF"}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <span
                className="text-[32px] leading-[38px] font-semibold tracking-tight text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                style={{ fontFamily: '"Space Grotesk", sans-serif' }}
              >
                {ledger.tradesUsed} / {config.maxDailyTrades.enabled ? config.maxDailyTrades.limit : "∞"}
              </span>
              <div className="w-full h-1.5 rounded-full bg-[#E8E7F2] dark:bg-[#282A31] overflow-hidden">
                <div
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    tradesCapReached
                      ? "bg-[#BA1A1A] dark:bg-[#FFB4AB]"
                      : "bg-[#00329B] dark:bg-[#B6C4FF]"
                  }`}
                  style={{ width: `${config.maxDailyTrades.enabled ? tradesPct : 0}%` }}
                />
              </div>
            </div>
          </article>

          {/* KPI 2: Account Equity */}
          <article className="h-full rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] p-5 flex flex-col justify-between gap-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] leading-[20px] font-semibold text-[#434654] dark:text-[#C4C5D6]">
                Account Equity
              </span>
              <span
                className="text-[12px] leading-[16px] text-[#00329B] dark:text-[#B6C4FF] bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] px-2.5 py-0.5 rounded-full whitespace-nowrap"
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                USDC
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span
                className="text-[32px] leading-[38px] font-semibold tracking-tight text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                style={{ fontFamily: '"Space Grotesk", sans-serif' }}
              >
                $
                {liveEquity.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span
                className="text-[12px] leading-[16px] text-[#434654] dark:text-[#C4C5D6] tabular-nums"
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                Open Positions: {openPositionsCount}
              </span>
            </div>
          </article>

          {/* KPI 3: Daily Net PnL */}
          <article className="h-full rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] p-5 flex flex-col justify-between gap-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] leading-[20px] font-semibold text-[#434654] dark:text-[#C4C5D6]">
                Daily Net PnL
              </span>
              <span
                className="text-[12px] leading-[16px] text-[#434654] dark:text-[#C4C5D6] bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] px-2.5 py-0.5 rounded-full tabular-nums whitespace-nowrap"
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                {todayKey}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span
                className={`text-[32px] leading-[38px] font-semibold tracking-tight tabular-nums ${
                  liveDailyPnl > 0
                    ? "text-[#0D6B4B] dark:text-[#6EE7B7]"
                    : liveDailyPnl < 0
                      ? "text-[#BA1A1A] dark:text-[#FFB4AB]"
                      : "text-[#1A1B23] dark:text-[#E2E1EC]"
                }`}
                style={{ fontFamily: '"Space Grotesk", sans-serif' }}
              >
                {liveDailyPnl >= 0 ? "+" : "-"}${Math.abs(liveDailyPnl).toFixed(2)}
              </span>
              <span
                className={`text-[12px] leading-[16px] tabular-nums ${
                  liveDailyPnl > 0
                    ? "text-[#0D6B4B] dark:text-[#6EE7B7]"
                    : liveDailyPnl < 0
                      ? "text-[#BA1A1A] dark:text-[#FFB4AB]"
                      : "text-[#434654] dark:text-[#C4C5D6]"
                }`}
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                {liveDailyPnlPct !== null
                  ? `${liveDailyPnlPct >= 0 ? "+" : ""}${liveDailyPnlPct.toFixed(2)}% of equity`
                  : "0.00% of equity"}
              </span>
            </div>
          </article>

          {/* KPI 4: Active Rule Guards */}
          <article className="h-full rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] p-5 flex flex-col justify-between gap-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] leading-[20px] font-semibold text-[#434654] dark:text-[#C4C5D6]">
                Active Rule Guards
              </span>
              <ShieldCheck className="w-5 h-5 text-[#00329B] dark:text-[#B6C4FF]" />
            </div>
            <div className="flex flex-col gap-1">
              <span
                className="text-[32px] leading-[38px] font-semibold tracking-tight text-[#00329B] dark:text-[#B6C4FF] tabular-nums"
                style={{ fontFamily: '"Space Grotesk", sans-serif' }}
              >
                {armedCount} / 8 armed
              </span>
              <span
                className="text-[12px] leading-[16px] text-[#434654] dark:text-[#C4C5D6] tabular-nums"
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                {timeLocked && config.lockUntil
                  ? `Time-Lock: ${formatCountdown(config.lockUntil - nowMs)}`
                  : "Time-Lock: Unlocked"}
              </span>
            </div>
          </article>
        </section>

        {/* Primary Gate & Zero-Override Commitment Lock */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 Cols: Rule 01 · Max Daily Trades Limit */}
          <article className="lg:col-span-7 h-full rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] p-6 flex flex-col justify-between gap-5 shadow-sm">
            <div className="flex flex-col gap-4">
              <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] text-[#00329B] dark:text-[#B6C4FF] flex items-center justify-center shrink-0">
                    <Filter className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="text-[12px] leading-[16px] text-[#00329B] dark:text-[#B6C4FF] bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] px-2.5 py-0.5 rounded-full whitespace-nowrap"
                        style={{ fontFamily: '"Space Mono", monospace' }}
                      >
                        RULE 01 · PRIMARY GATE
                      </span>
                      <span className="text-[12px] leading-[16px] font-semibold text-[#434654] dark:text-[#C4C5D6] whitespace-nowrap">
                        {tradesCapReached
                          ? `Locked (${ledger.tradesUsed}/${config.maxDailyTrades.limit})`
                          : config.maxDailyTrades.enabled
                            ? "Gate active"
                            : "Gate disabled"}
                      </span>
                    </div>
                    <h2
                      className="text-[20px] leading-[26px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC]"
                      style={{ fontFamily: '"Space Grotesk", sans-serif' }}
                    >
                      Max Daily Trades Limit
                    </h2>
                  </div>
                </div>

                <RuleSwitch
                  checked={config.maxDailyTrades.enabled}
                  onLabel="Enabled"
                  offLabel="Disabled"
                  onClick={() =>
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      maxDailyTrades: {
                        ...prev.maxDailyTrades,
                        enabled: !prev.maxDailyTrades.enabled,
                      },
                    }))
                  }
                />
              </header>

              <p className="text-[15px] leading-[22px] text-[#434654] dark:text-[#C4C5D6]">
                Set the exact daily trade cap (e.g., 1). As soon as that count fills, both Buy and
                Sell order buttons disable simultaneously until 00:00 UTC.
              </p>

              {/* Stepper & Presets */}
              <div className="rounded-lg bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-[14px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC] whitespace-nowrap">
                    Daily Cap
                  </span>
                  <div className="inline-flex items-center rounded-full bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] p-1">
                    <button
                      type="button"
                      aria-label="Decrease daily trade cap"
                      onClick={() => handleStepMaxTrades(-1)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#1A1B23] dark:text-[#E2E1EC] hover:bg-[#F3F2FD] dark:hover:bg-[#282A31] transition-colors"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      id="armor-max-trades-input"
                      type="text"
                      inputMode="numeric"
                      value={maxTradesDraft}
                      onChange={(e) => handleMaxTradesInput(e.target.value)}
                      onBlur={handleMaxTradesBlur}
                      className="w-12 bg-transparent border-0 text-center text-[14px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums focus:outline-none focus:ring-0"
                      style={{ fontFamily: '"Space Mono", monospace' }}
                    />
                    <button
                      type="button"
                      aria-label="Increase daily trade cap"
                      onClick={() => handleStepMaxTrades(1)}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#1A1B23] dark:text-[#E2E1EC] hover:bg-[#F3F2FD] dark:hover:bg-[#282A31] transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {MAX_TRADE_PRESETS.map((preset) => {
                    const active =
                      config.maxDailyTrades.enabled && config.maxDailyTrades.limit === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleSetMaxTradesPreset(preset)}
                        className={`rounded-full px-3 py-1 text-[12px] leading-[16px] transition-colors whitespace-nowrap ${
                          active
                            ? "bg-[#00329B] dark:bg-[#1B49C2] text-white font-semibold"
                            : "bg-white dark:bg-[#0C0E15] text-[#434654] dark:text-[#C4C5D6] border border-[#C4C5D6] dark:border-[#434654] hover:border-[#00329B] dark:hover:border-[#B6C4FF]"
                        }`}
                        style={{ fontFamily: '"Space Mono", monospace' }}
                      >
                        {preset} {preset === 1 ? "Trade" : "Trades"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Dual-Side Order Gate Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-md bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] px-4 py-3 flex items-center justify-between gap-2">
                <span
                  className="text-[12px] text-[#1A1B23] dark:text-[#E2E1EC]"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  BUY / LONG Gate
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${
                    bothSidesLocked
                      ? "bg-[#FFDAD6] dark:bg-[#93000A] text-[#93000A] dark:text-[#FFDAD6]"
                      : "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5]"
                  }`}
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  {bothSidesLocked ? "LOCKED" : "OPEN"}
                </span>
              </div>

              <div className="rounded-md bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] px-4 py-3 flex items-center justify-between gap-2">
                <span
                  className="text-[12px] text-[#1A1B23] dark:text-[#E2E1EC]"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  SELL / SHORT Gate
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${
                    bothSidesLocked
                      ? "bg-[#FFDAD6] dark:bg-[#93000A] text-[#93000A] dark:text-[#FFDAD6]"
                      : "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5]"
                  }`}
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  {bothSidesLocked ? "LOCKED" : "OPEN"}
                </span>
              </div>
            </div>
          </article>

          {/* Right 5 Cols: Zero-Override Commitment Lock */}
          <article className="lg:col-span-5 h-full rounded-xl bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-6 flex flex-col justify-between gap-5 shadow-sm">
            <div className="flex flex-col gap-4">
              <header className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] text-[#904D00] dark:text-[#FFB77D] flex items-center justify-center shrink-0">
                    {timeLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
                  </div>
                  <h2
                    className="text-[20px] leading-[26px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC]"
                    style={{ fontFamily: '"Space Grotesk", sans-serif' }}
                  >
                    Zero-Override Commitment Lock
                  </h2>
                </div>
                <span
                  className={`text-[12px] leading-[16px] px-3 py-1 rounded-full border whitespace-nowrap shrink-0 ${
                    timeLocked
                      ? "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5] border-[#0D6B4B]/30"
                      : "bg-white dark:bg-[#0C0E15] text-[#904D00] dark:text-[#FFB77D] border-[#C4C5D6] dark:border-[#434654]"
                  }`}
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  {timeLocked && config.lockUntil
                    ? `LOCKED · ${formatCountdown(config.lockUntil - nowMs)}`
                    : "UNLOCKED"}
                </span>
              </header>

              <p className="text-[15px] leading-[22px] text-[#434654] dark:text-[#C4C5D6]">
                Lock your rules against impulse edits. While active, limits cannot be increased,
                rules cannot be disabled, and today&apos;s counter cannot be reset.
              </p>

              <div className="grid grid-cols-4 gap-2">
                {LOCK_DURATIONS.map((d, idx) => {
                  const selected = selectedLockIdx === idx;
                  return (
                    <button
                      key={d.label}
                      type="button"
                      disabled={timeLocked}
                      onClick={() => setSelectedLockIdx(idx)}
                      className={`rounded-lg py-2.5 text-[14px] font-bold border transition-colors ${
                        selected
                          ? "bg-[#00329B] dark:bg-[#1B49C2] text-white border-[#00329B] dark:border-[#1B49C2]"
                          : "bg-white dark:bg-[#0C0E15] text-[#1A1B23] dark:text-[#E2E1EC] border-[#C4C5D6] dark:border-[#434654] hover:border-[#00329B] dark:hover:border-[#B6C4FF]"
                      } disabled:opacity-60`}
                      style={{ fontFamily: '"Space Mono", monospace' }}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-4 pt-4 border-t border-[#C4C5D6] dark:border-[#434654]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[14px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC]">
                    Strict Dual-Side Lock Policy
                  </span>
                  <span className="text-[13px] leading-[18px] text-[#434654] dark:text-[#C4C5D6]">
                    {config.allowReduceOnlyExit
                      ? "Reduce-Only bypass ON: Reduce-Only orders can close open positions."
                      : "Once limit hits, both Buy & Sell disable in Order Entry. Close positions from Positions table."}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      allowReduceOnlyExit: !prev.allowReduceOnlyExit,
                    }))
                  }
                  className="text-[12px] text-[#00329B] dark:text-[#B6C4FF] bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-2.5 py-1 rounded-full whitespace-nowrap shrink-0 hover:border-[#00329B] dark:hover:border-[#B6C4FF]"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  {config.allowReduceOnlyExit ? "RO Bypass" : "Strict Lock"}
                </button>
              </div>

              <button
                type="button"
                onClick={handleEngageSelectedTimeLock}
                disabled={timeLocked}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#00329B] hover:bg-[#1B49C2] dark:bg-[#1B49C2] dark:hover:bg-[#2A54CD] text-white px-6 py-3 text-[14px] font-semibold transition-colors disabled:opacity-65 disabled:cursor-not-allowed"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {timeLocked && config.lockUntil
                    ? `Rules Locked (${formatCountdown(config.lockUntil - nowMs)})`
                    : `Lock Rules for ${selectedLock.label}`}
                </span>
              </button>
            </div>
          </article>
        </section>

        {/* Pre-Trade Risk Matrix */}
        <section className="flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2
                className="text-[24px] leading-[30px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC]"
                style={{ fontFamily: '"Space Grotesk", sans-serif' }}
              >
                Pre-Trade Risk Matrix
              </h2>
              <p className="text-[15px] leading-[22px] text-[#434654] dark:text-[#C4C5D6]">
                Toggle and configure individual discipline guardrails before orders reach execution.
              </p>
            </div>
            <span
              className="text-[12px] text-[#434654] dark:text-[#C4C5D6] bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] rounded-full px-3 py-1.5 self-start sm:self-auto whitespace-nowrap"
              style={{ fontFamily: '"Space Mono", monospace' }}
            >
              Enforced synchronously inside Order Entry
            </span>
          </div>

          {/* Dedicated Lot Size Lock Card */}
          <article
            className={`rounded-xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-sm transition-colors ${
              config.maxLotSize.locked
                ? "bg-[#F3F2FD] dark:bg-[#1A1B23] border-[#00329B] dark:border-[#B6C4FF]/60"
                : "bg-white dark:bg-[#0C0E15] border-[#C4C5D6] dark:border-[#434654]"
            }`}
          >
            <div className="flex items-start gap-3.5 max-w-xl">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  config.maxLotSize.locked
                    ? "bg-[#D3F4E5] dark:bg-[#053B27] border-[#0D6B4B]/30 text-[#053B27] dark:text-[#D3F4E5]"
                    : "bg-[#F3F2FD] dark:bg-[#1A1B23] border-[#C4C5D6] dark:border-[#434654] text-[#00329B] dark:text-[#B6C4FF]"
                }`}
              >
                <Scale className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-[12px] text-[#434654] dark:text-[#C4C5D6]"
                    style={{ fontFamily: '"Space Mono", monospace' }}
                  >
                    RULE 02 · LOT LOCK
                  </span>
                  {config.maxLotSize.locked && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5] px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{ fontFamily: '"Space Mono", monospace' }}
                    >
                      <Lock className="w-3 h-3" />
                      LOCKED AT {config.maxLotSize.maxLot}
                    </span>
                  )}
                </div>
                <h3
                  className="text-[18px] leading-[24px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC]"
                  style={{ fontFamily: '"Space Grotesk", sans-serif' }}
                >
                  Max Lot Size Lock
                </h3>
                <p className="text-[13px] leading-[18px] text-[#434654] dark:text-[#C4C5D6]">
                  Enter your maximum allowed lot / quantity and lock it. Any order in the terminal
                  exceeding this lot disables Buy &amp; Sell automatically.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {LOT_SIZE_PRESETS.map((preset) => {
                  const selected =
                    config.maxLotSize.enabled && Math.abs(config.maxLotSize.maxLot - preset) < 1e-6;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={config.maxLotSize.locked}
                      onClick={() => handleLockLot(preset)}
                      className={`rounded-full px-3 py-1 text-[12px] border transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                        selected
                          ? "bg-[#00329B] dark:bg-[#1B49C2] text-white border-[#00329B]"
                          : "bg-white dark:bg-[#0C0E15] text-[#434654] dark:text-[#C4C5D6] border-[#C4C5D6] dark:border-[#434654] hover:border-[#00329B]"
                      }`}
                      style={{ fontFamily: '"Space Mono", monospace' }}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="armor-lot-lock-input"
                  type="text"
                  inputMode="decimal"
                  disabled={config.maxLotSize.locked}
                  value={lotDraft}
                  onChange={(e) => handleLotInput(e.target.value)}
                  placeholder="0.1"
                  className="w-24 rounded-full bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-3 py-2 text-center text-[13px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums focus:border-[#00329B] focus:outline-none disabled:opacity-65"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                />

                {config.maxLotSize.locked ? (
                  <button
                    type="button"
                    onClick={handleUnlockLot}
                    disabled={timeLocked}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5] border border-[#0D6B4B]/40 px-4 py-2 text-[13px] font-semibold whitespace-nowrap hover:opacity-90 disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lot Locked · Unlock</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleLockLot()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#00329B] hover:bg-[#1B49C2] dark:bg-[#1B49C2] dark:hover:bg-[#2A54CD] text-white px-4 py-2 text-[13px] font-semibold whitespace-nowrap transition-colors"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock Lot</span>
                  </button>
                )}

                <RuleSwitch
                  checked={config.maxLotSize.enabled}
                  onLabel="Armed"
                  offLabel="Off"
                  onClick={() =>
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      maxLotSize: { ...prev.maxLotSize, enabled: !prev.maxLotSize.enabled },
                    }))
                  }
                />
              </div>
            </div>
          </article>

          {/* 3x2 Rule Cards (Rules 03 - 08) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
            {/* RULE 03: Max Leverage Cap */}
            <MatrixCard
              code="RULE 03"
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
              <div className="rounded-lg bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="lev-input"
                    className="text-[12px] font-semibold text-[#434654] dark:text-[#C4C5D6]"
                  >
                    Ceiling (x)
                  </label>
                  <input
                    id="lev-input"
                    type="number"
                    min={1}
                    max={50}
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
                    className="w-20 rounded-md bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-2 py-1 text-right text-[14px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                    style={{ fontFamily: '"Space Mono", monospace' }}
                  />
                </div>
                <input
                  type="range"
                  min={1}
                  max={50}
                  value={Math.min(50, config.maxLeverage.max)}
                  aria-label="Max leverage slider"
                  onChange={(e) =>
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      maxLeverage: { ...prev.maxLeverage, max: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#00329B] dark:accent-[#B6C4FF] cursor-pointer"
                />
              </div>
            </MatrixCard>

            {/* RULE 04: Mandatory Stop-Loss */}
            <MatrixCard
              code="RULE 04"
              icon={<ShieldCheck className="w-4 h-4" />}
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
              <div className="rounded-lg bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-3.5 flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#434654] dark:text-[#C4C5D6]">
                  Validation
                </span>
                <span
                  className={`text-[12px] px-2.5 py-1 rounded-full whitespace-nowrap ${
                    config.requireStopLoss.enabled
                      ? "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5]"
                      : "bg-white dark:bg-[#0C0E15] text-[#434654] dark:text-[#C4C5D6] border border-[#C4C5D6] dark:border-[#434654]"
                  }`}
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  {config.requireStopLoss.enabled ? "SL Required" : "Optional"}
                </span>
              </div>
            </MatrixCard>

            {/* RULE 05: Max Risk Per Trade (%) */}
            <MatrixCard
              code="RULE 05"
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
              <div className="rounded-lg bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-3.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="risk-pct-input"
                  className="text-[12px] font-semibold text-[#434654] dark:text-[#C4C5D6]"
                >
                  Max Equity %
                </label>
                <input
                  id="risk-pct-input"
                  type="number"
                  step={0.1}
                  min={0.1}
                  max={25}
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
                  className="w-24 rounded-md bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-2 py-1 text-right text-[14px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                />
              </div>
            </MatrixCard>

            {/* RULE 06: Daily Loss Limit (%) */}
            <MatrixCard
              code="RULE 06"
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
              <div className="rounded-lg bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="loss-cap-input"
                    className="text-[12px] font-semibold text-[#434654] dark:text-[#C4C5D6]"
                  >
                    Drawdown Cap %
                  </label>
                  <input
                    id="loss-cap-input"
                    type="number"
                    step={0.1}
                    min={0.5}
                    max={25}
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
                    className="w-20 rounded-md bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-2 py-1 text-right text-[14px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                    style={{ fontFamily: '"Space Mono", monospace' }}
                  />
                </div>
                <input
                  type="range"
                  step={0.1}
                  min={0.5}
                  max={20}
                  value={Math.min(20, config.dailyLossLimitPct.maxPct)}
                  aria-label="Daily loss limit slider"
                  onChange={(e) =>
                    applyConfigUpdate((prev) => ({
                      ...prev,
                      dailyLossLimitPct: {
                        ...prev.dailyLossLimitPct,
                        maxPct: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full accent-[#00329B] dark:accent-[#B6C4FF] cursor-pointer"
                />
              </div>
            </MatrixCard>

            {/* RULE 07: Max Open Positions */}
            <MatrixCard
              code="RULE 07"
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
              <div className="rounded-lg bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-3.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="open-pos-input"
                  className="text-[12px] text-[#434654] dark:text-[#C4C5D6] tabular-nums"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  Live: {openPositionsCount} / {config.maxOpenPositions.max}
                </label>
                <input
                  id="open-pos-input"
                  type="number"
                  min={1}
                  max={50}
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
                  className="w-20 rounded-md bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-2 py-1 text-right text-[14px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                />
              </div>
            </MatrixCard>

            {/* RULE 08: Loss-Streak Cooldown */}
            <MatrixCard
              code="RULE 08"
              icon={<Flame className="w-4 h-4 text-[#904D00] dark:text-[#FFB77D]" />}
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
              <div className="rounded-lg bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-3.5 grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="streak-losses"
                    className="text-[12px] font-semibold text-[#434654] dark:text-[#C4C5D6]"
                  >
                    After Losses
                  </label>
                  <input
                    id="streak-losses"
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
                    className="w-full rounded-md bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-2 py-1 text-right text-[14px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                    style={{ fontFamily: '"Space Mono", monospace' }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="streak-cooldown"
                    className="text-[12px] font-semibold text-[#434654] dark:text-[#C4C5D6]"
                  >
                    Cooldown (min)
                  </label>
                  <input
                    id="streak-cooldown"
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
                    className="w-full rounded-md bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] px-2 py-1 text-right text-[14px] font-bold text-[#1A1B23] dark:text-[#E2E1EC] tabular-nums"
                    style={{ fontFamily: '"Space Mono", monospace' }}
                  />
                </div>
              </div>
            </MatrixCard>
          </div>
        </section>

        {/* Today's Guarded Order Ledger */}
        <section
          id="ledger"
          className="rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] shadow-sm overflow-hidden"
        >
          <header className="px-6 py-4 border-b border-[#C4C5D6] dark:border-[#434654] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2
                className="text-[20px] leading-[26px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC]"
                style={{ fontFamily: '"Space Grotesk", sans-serif' }}
              >
                Today&apos;s Guarded Order Ledger
              </h2>
              <span
                className="text-[12px] text-[#434654] dark:text-[#C4C5D6] tabular-nums"
                style={{ fontFamily: '"Space Mono", monospace' }}
              >
                {ledger.dateKey} UTC · {filteredLog.length} shown
              </span>
            </div>

            <div className="inline-flex items-center gap-1 rounded-full bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] p-1 self-start sm:self-auto">
              {(["ALL", "EXECUTED", "REDUCE_ONLY"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setLedgerFilter(tab)}
                  className={`rounded-full px-3 py-0.5 text-[12px] transition-colors whitespace-nowrap ${
                    ledgerFilter === tab
                      ? "bg-[#00329B] dark:bg-[#1B49C2] text-white font-semibold"
                      : "text-[#434654] dark:text-[#C4C5D6] hover:text-[#1A1B23] dark:hover:text-white"
                  }`}
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  {tab === "ALL" ? "All" : tab === "EXECUTED" ? "Counted" : "Reduce-Only"}
                </button>
              ))}
            </div>
          </header>

          {filteredLog.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-1.5">
              <ShieldOff className="w-5 h-5 mx-auto text-[#747685]" />
              <p className="text-[13px] text-[#434654] dark:text-[#C4C5D6]">
                No orders recorded in this view yet today. Launch Terminal to test live Armor
                enforcement.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#C4C5D6] dark:border-[#434654] bg-[#F3F2FD] dark:bg-[#1A1B23] text-[12px] font-semibold text-[#434654] dark:text-[#C4C5D6]">
                    <th className="py-3 px-6 whitespace-nowrap">Time (UTC)</th>
                    <th className="py-3 px-4 whitespace-nowrap">Market</th>
                    <th className="py-3 px-4 whitespace-nowrap">Side</th>
                    <th className="py-3 px-4 whitespace-nowrap">Type</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Qty</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Price</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Lev</th>
                    <th className="py-3 px-4 whitespace-nowrap">SL</th>
                    <th className="py-3 px-6 text-right whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody
                  className="divide-y divide-[#C4C5D6] dark:divide-[#434654] text-[12px] tabular-nums"
                  style={{ fontFamily: '"Space Mono", monospace' }}
                >
                  {filteredLog.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-[#F3F2FD] dark:hover:bg-[#1A1B23] transition-colors"
                    >
                      <td className="py-3.5 px-6 text-[#434654] dark:text-[#C4C5D6] whitespace-nowrap">
                        {formatUtcTime(entry.timestamp)}
                      </td>
                      <td className="py-3.5 px-4 text-[#1A1B23] dark:text-[#E2E1EC] font-bold whitespace-nowrap">
                        {entry.symbol}
                      </td>
                      <td
                        className={`py-3.5 px-4 font-bold whitespace-nowrap ${
                          entry.side === "BUY"
                            ? "text-[#0D6B4B] dark:text-[#6EE7B7]"
                            : "text-[#BA1A1A] dark:text-[#FFB4AB]"
                        }`}
                      >
                        {entry.side}
                      </td>
                      <td className="py-3.5 px-4 text-[#434654] dark:text-[#C4C5D6] whitespace-nowrap">
                        {entry.orderType}
                      </td>
                      <td className="py-3.5 px-4 text-right text-[#1A1B23] dark:text-[#E2E1EC] whitespace-nowrap">
                        {entry.quantity}
                      </td>
                      <td className="py-3.5 px-4 text-right text-[#434654] dark:text-[#C4C5D6] whitespace-nowrap">
                        {entry.price !== null ? entry.price : "MKT"}
                      </td>
                      <td className="py-3.5 px-4 text-right text-[#434654] dark:text-[#C4C5D6] whitespace-nowrap">
                        {entry.leverage !== null ? `${entry.leverage.toFixed(1)}x` : "—"}
                      </td>
                      <td className="py-3.5 px-4 text-[#434654] dark:text-[#C4C5D6] whitespace-nowrap">
                        {entry.hasStopLoss ? "YES" : "NO"}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        {entry.status === "REDUCE_ONLY" ? (
                          <span className="inline-flex items-center rounded-full bg-[#F3F2FD] dark:bg-[#1A1B23] text-[#904D00] dark:text-[#FFB77D] border border-[#C4C5D6] dark:border-[#434654] px-2.5 py-0.5">
                            REDUCE_ONLY
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-[#00329B] dark:bg-[#1B49C2] text-white px-2.5 py-0.5">
                            EXECUTED
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

interface RuleSwitchProps {
  checked: boolean;
  onLabel: string;
  offLabel: string;
  onClick: () => void;
}

const RuleSwitch: React.FC<RuleSwitchProps> = ({ checked, onLabel, offLabel, onClick }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] leading-[16px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
      checked
        ? "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5]"
        : "bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] text-[#434654] dark:text-[#C4C5D6]"
    }`}
  >
    <span
      className={`w-1.5 h-1.5 rounded-full ${
        checked ? "bg-[#0D6B4B] dark:bg-[#6EE7B7]" : "bg-[#747685]"
      }`}
      aria-hidden="true"
    />
    <span>{checked ? onLabel : offLabel}</span>
  </button>
);

interface MatrixCardProps {
  code: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const MatrixCard: React.FC<MatrixCardProps> = ({
  code,
  icon,
  title,
  description,
  enabled,
  onToggle,
  children,
}) => (
  <article className="h-full rounded-xl bg-white dark:bg-[#0C0E15] border border-[#C4C5D6] dark:border-[#434654] p-5 flex flex-col justify-between gap-5 shadow-sm transition-colors hover:border-[#00329B] dark:hover:border-[#B6C4FF]">
    <div className="flex flex-col gap-3.5">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              enabled
                ? "bg-[#D3F4E5] dark:bg-[#053B27] text-[#053B27] dark:text-[#D3F4E5]"
                : "bg-[#F3F2FD] dark:bg-[#1A1B23] border border-[#C4C5D6] dark:border-[#434654] text-[#00329B] dark:text-[#B6C4FF]"
            }`}
          >
            {icon}
          </div>
          <span
            className="text-[12px] text-[#434654] dark:text-[#C4C5D6]"
            style={{ fontFamily: '"Space Mono", monospace' }}
          >
            {code}
          </span>
        </div>

        <RuleSwitch checked={enabled} onLabel="Armed" offLabel="Off" onClick={onToggle} />
      </header>

      <div className="flex flex-col gap-1">
        <h3
          className="text-[18px] leading-[24px] font-semibold text-[#1A1B23] dark:text-[#E2E1EC]"
          style={{ fontFamily: '"Space Grotesk", sans-serif' }}
        >
          {title}
        </h3>
        <p className="text-[13px] leading-[18px] text-[#434654] dark:text-[#C4C5D6]">{description}</p>
      </div>
    </div>

    <div>{children}</div>
  </article>
);
