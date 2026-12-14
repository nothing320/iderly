import { useSyncExternalStore } from "react";
import { STORAGE_KEYS, type DexNetworkId } from "../config/dexConfig";

export interface ArmorRulesConfig {
  maxDailyTrades: {
    enabled: boolean;
    limit: number;
  };
  maxLotSize: {
    enabled: boolean;
    maxLot: number;
    locked: boolean;
  };
  maxLeverage: {
    enabled: boolean;
    max: number;
  };
  requireStopLoss: {
    enabled: boolean;
  };
  maxRiskPerTradePct: {
    enabled: boolean;
    maxPct: number;
  };
  dailyLossLimitPct: {
    enabled: boolean;
    maxPct: number;
  };
  maxOpenPositions: {
    enabled: boolean;
    max: number;
  };
  lossCooldown: {
    enabled: boolean;
    afterLosses: number;
    minutes: number;
  };
  allowReduceOnlyExit: boolean;
  lockUntil: number | null;
}

export interface ArmorTradeLogEntry {
  id: string;
  orderId: string;
  timestamp: number;
  symbol: string;
  side: "BUY" | "SELL";
  orderType: string;
  quantity: number;
  price: number | null;
  leverage: number | null;
  hasStopLoss: boolean;
  status: "EXECUTED" | "REDUCE_ONLY";
}

export interface ArmorDailyLedger {
  dateKey: string;
  tradesUsed: number;
  countedOrderIds: string[];
  counterResetAt: number;
  consecutiveLosses: number;
  cooldownUntil: number | null;
  manualFrozen: boolean;
  tradeLog: ArmorTradeLogEntry[];
}

export interface ArmorOrderContext {
  symbol: string;
  side: "BUY" | "SELL";
  orderType: string;
  quantity: number;
  entryPrice: number | null;
  markPrice: number | null;
  stopLossPrice: number | null;
  reduceOnly: boolean;
  effectiveLeverage: number | null;
  currentPositionQty: number;
  openPositionsCount: number;
  openPositionSymbols: string[];
  totalCollateral: number;
  dailyRealizedPnl: number;
  unrealizedPnl: number;
  canTrade: boolean;
}

export interface ArmorRuleCheck {
  id:
    | "maxDailyTrades"
    | "maxLotSize"
    | "maxLeverage"
    | "requireStopLoss"
    | "maxRiskPerTradePct"
    | "dailyLossLimitPct"
    | "maxOpenPositions"
    | "lossCooldown";
  label: string;
  status: "pass" | "warn" | "block" | "off";
  detail: string;
}

export interface ArmorEvaluation {
  blocked: boolean;
  hardLocked: boolean;
  isReduceOnlyExit: boolean;
  tradesUsed: number;
  tradesLimit: number | null;
  primaryReason: string | null;
  blockButtonLabel: string;
  dailyPnlUsd: number;
  dailyPnlPct: number | null;
  cooldownRemainingSec: number;
  checks: ArmorRuleCheck[];
}

export interface ArmorStoreSnapshot {
  scopeKey: string;
  networkId: DexNetworkId;
  accountLabel: string;
  config: ArmorRulesConfig;
  ledger: ArmorDailyLedger;
  orderContext: ArmorOrderContext | null;
  evaluation: ArmorEvaluation;
}

const LEGACY_V1_CONFIG_PREFIX = "impulse_armor_rules_v1::";
const CONFIG_STORAGE_PREFIX = "impulse_armor_rules_v2::";
const LEDGER_STORAGE_PREFIX = "impulse_armor_ledger_v1::";

export function getUtcDateKey(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function getMsUntilUtcReset(now = Date.now()): number {
  const d = new Date(now);
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(0, nextMidnight - now);
}

export const DEFAULT_ARMOR_CONFIG: ArmorRulesConfig = {
  maxDailyTrades: {
    enabled: true,
    limit: 3,
  },
  maxLotSize: {
    enabled: false,
    maxLot: 0.1,
    locked: false,
  },
  maxLeverage: {
    enabled: false,
    max: 10,
  },
  requireStopLoss: {
    enabled: false,
  },
  maxRiskPerTradePct: {
    enabled: false,
    maxPct: 1.5,
  },
  dailyLossLimitPct: {
    enabled: false,
    maxPct: 3,
  },
  maxOpenPositions: {
    enabled: false,
    max: 2,
  },
  lossCooldown: {
    enabled: false,
    afterLosses: 2,
    minutes: 30,
  },
  allowReduceOnlyExit: false,
  lockUntil: null,
};

function createEmptyLedger(dateKey = getUtcDateKey()): ArmorDailyLedger {
  return {
    dateKey,
    tradesUsed: 0,
    countedOrderIds: [],
    counterResetAt: Date.now(),
    consecutiveLosses: 0,
    cooldownUntil: null,
    manualFrozen: false,
    tradeLog: [],
  };
}

function readInitialNetwork(): DexNetworkId {
  if (typeof window === "undefined") return "testnet";
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.networkId);
    return raw === "mainnet" ? "mainnet" : "testnet";
  } catch {
    return "testnet";
  }
}

function normalizeConfig(raw: Partial<ArmorRulesConfig> | null | undefined): ArmorRulesConfig {
  const lockUntil =
    typeof raw?.lockUntil === "number" && raw.lockUntil > Date.now() ? raw.lockUntil : null;

  return {
    maxDailyTrades: {
      enabled: raw?.maxDailyTrades?.enabled ?? DEFAULT_ARMOR_CONFIG.maxDailyTrades.enabled,
      limit: clampInt(raw?.maxDailyTrades?.limit, 1, 500, DEFAULT_ARMOR_CONFIG.maxDailyTrades.limit),
    },
    maxLotSize: {
      enabled: raw?.maxLotSize?.enabled ?? DEFAULT_ARMOR_CONFIG.maxLotSize.enabled,
      maxLot: clampLot(raw?.maxLotSize?.maxLot, 0.0001, 100000, DEFAULT_ARMOR_CONFIG.maxLotSize.maxLot),
      locked: Boolean(raw?.maxLotSize?.locked),
    },
    maxLeverage: {
      enabled: raw?.maxLeverage?.enabled ?? DEFAULT_ARMOR_CONFIG.maxLeverage.enabled,
      max: clampNumber(raw?.maxLeverage?.max, 1, 100, DEFAULT_ARMOR_CONFIG.maxLeverage.max),
    },
    requireStopLoss: {
      enabled: raw?.requireStopLoss?.enabled ?? DEFAULT_ARMOR_CONFIG.requireStopLoss.enabled,
    },
    maxRiskPerTradePct: {
      enabled: raw?.maxRiskPerTradePct?.enabled ?? DEFAULT_ARMOR_CONFIG.maxRiskPerTradePct.enabled,
      maxPct: clampNumber(
        raw?.maxRiskPerTradePct?.maxPct,
        0.1,
        100,
        DEFAULT_ARMOR_CONFIG.maxRiskPerTradePct.maxPct,
      ),
    },
    dailyLossLimitPct: {
      enabled: raw?.dailyLossLimitPct?.enabled ?? DEFAULT_ARMOR_CONFIG.dailyLossLimitPct.enabled,
      maxPct: clampNumber(
        raw?.dailyLossLimitPct?.maxPct,
        0.1,
        100,
        DEFAULT_ARMOR_CONFIG.dailyLossLimitPct.maxPct,
      ),
    },
    maxOpenPositions: {
      enabled: raw?.maxOpenPositions?.enabled ?? DEFAULT_ARMOR_CONFIG.maxOpenPositions.enabled,
      max: clampInt(raw?.maxOpenPositions?.max, 1, 50, DEFAULT_ARMOR_CONFIG.maxOpenPositions.max),
    },
    lossCooldown: {
      enabled: raw?.lossCooldown?.enabled ?? DEFAULT_ARMOR_CONFIG.lossCooldown.enabled,
      afterLosses: clampInt(
        raw?.lossCooldown?.afterLosses,
        1,
        20,
        DEFAULT_ARMOR_CONFIG.lossCooldown.afterLosses,
      ),
      minutes: clampInt(raw?.lossCooldown?.minutes, 1, 1440, DEFAULT_ARMOR_CONFIG.lossCooldown.minutes),
    },
    allowReduceOnlyExit: raw?.allowReduceOnlyExit ?? DEFAULT_ARMOR_CONFIG.allowReduceOnlyExit,
    lockUntil,
  };
}

function normalizeLedger(raw: Partial<ArmorDailyLedger> | null | undefined): ArmorDailyLedger {
  const today = getUtcDateKey();
  if (!raw || raw.dateKey !== today) {
    return createEmptyLedger(today);
  }
  const cooldownUntil =
    typeof raw.cooldownUntil === "number" && raw.cooldownUntil > Date.now()
      ? raw.cooldownUntil
      : null;

  return {
    dateKey: today,
    tradesUsed: clampInt(raw.tradesUsed, 0, 10000, 0),
    countedOrderIds: Array.isArray(raw.countedOrderIds)
      ? raw.countedOrderIds.filter((id): id is string => typeof id === "string").slice(-300)
      : [],
    counterResetAt: typeof raw.counterResetAt === "number" ? raw.counterResetAt : Date.now(),
    consecutiveLosses: clampInt(raw.consecutiveLosses, 0, 1000, 0),
    cooldownUntil,
    manualFrozen: Boolean(raw.manualFrozen),
    tradeLog: Array.isArray(raw.tradeLog) ? raw.tradeLog.slice(0, 100) : [],
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.round(val)));
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  const rounded = Math.round(val * 100) / 100;
  return Math.min(max, Math.max(min, rounded));
}

function clampLot(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  const rounded = Math.round(val * 10000) / 10000;
  return Math.min(max, Math.max(min, rounded));
}

function loadConfigForScope(scopeKey: string, networkId: DexNetworkId): ArmorRulesConfig {
  if (typeof window === "undefined") return DEFAULT_ARMOR_CONFIG;
  try {
    const exact = localStorage.getItem(`${CONFIG_STORAGE_PREFIX}${scopeKey}`);
    if (exact) {
      return normalizeConfig(JSON.parse(exact));
    }

    const v1Exact = localStorage.getItem(`${LEGACY_V1_CONFIG_PREFIX}${scopeKey}`);
    if (v1Exact) {
      const migrated = normalizeConfig({
        ...JSON.parse(v1Exact),
        allowReduceOnlyExit: false,
      });
      localStorage.setItem(`${CONFIG_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(migrated));
      return migrated;
    }

    const guestFallback = localStorage.getItem(`${CONFIG_STORAGE_PREFIX}${networkId}::guest`);
    if (guestFallback) {
      const parsed = normalizeConfig(JSON.parse(guestFallback));
      localStorage.setItem(`${CONFIG_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(parsed));
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_ARMOR_CONFIG;
}

function saveConfigForScope(scopeKey: string, config: ArmorRulesConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${CONFIG_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

function loadLedgerForScope(scopeKey: string): ArmorDailyLedger {
  if (typeof window === "undefined") return createEmptyLedger();
  try {
    const raw = localStorage.getItem(`${LEDGER_STORAGE_PREFIX}${scopeKey}`);
    if (raw) {
      return normalizeLedger(JSON.parse(raw));
    }
  } catch {
    // Ignore storage read errors
  }
  return createEmptyLedger();
}

function saveLedgerForScope(scopeKey: string, ledger: ArmorDailyLedger): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${LEDGER_STORAGE_PREFIX}${scopeKey}`, JSON.stringify(ledger));
  } catch {
    // Ignore storage quota errors
  }
}

export function isTimeLockActive(config: ArmorRulesConfig, now = Date.now()): boolean {
  return typeof config.lockUntil === "number" && config.lockUntil > now;
}

export function isPositionReducingOrder(ctx: ArmorOrderContext | null): boolean {
  if (!ctx) return false;
  return Boolean(ctx.reduceOnly);
}

export function evaluateArmorRules(
  config: ArmorRulesConfig,
  ledger: ArmorDailyLedger,
  ctx: ArmorOrderContext | null,
  now = Date.now(),
): ArmorEvaluation {
  const effectiveLedger =
    ledger.dateKey === getUtcDateKey(now) ? ledger : createEmptyLedger(getUtcDateKey(now));
  const isReduceOnlyExit = isPositionReducingOrder(ctx);
  const bypassForSafeExit = config.allowReduceOnlyExit && isReduceOnlyExit;

  const dailyPnlUsd = (ctx?.dailyRealizedPnl ?? 0) + (ctx?.unrealizedPnl ?? 0);
  const equityBase = ctx && ctx.totalCollateral > 0 ? ctx.totalCollateral : 0;
  const dailyPnlPct = equityBase > 0 ? (dailyPnlUsd / equityBase) * 100 : null;
  const cooldownRemainingSec =
    effectiveLedger.cooldownUntil && effectiveLedger.cooldownUntil > now
      ? Math.ceil((effectiveLedger.cooldownUntil - now) / 1000)
      : 0;

  const checks: ArmorRuleCheck[] = [];
  let firstBlockReason: string | null = null;
  let firstBlockLabel: string | null = null;
  let hardLocked = false;

  const recordBlock = (reason: string, label: string, hard = false) => {
    if (!firstBlockReason) {
      firstBlockReason = reason;
      firstBlockLabel = label;
    }
    if (hard) hardLocked = true;
  };

  // 0. Manual Session Freeze
  if (effectiveLedger.manualFrozen && !bypassForSafeExit) {
    recordBlock(
      "Session manually frozen in Armor until 00:00 UTC.",
      "Armor Frozen · Until 00:00 UTC",
      true,
    );
  }

  // 1. Max Daily Trades
  if (config.maxDailyTrades.enabled) {
    const limit = config.maxDailyTrades.limit;
    const used = effectiveLedger.tradesUsed;
    const exceeded = used >= limit;
    if (exceeded && !bypassForSafeExit) {
      const reason = `Daily trade cap reached (${used}/${limit} trades used). Buy & Sell locked until 00:00 UTC.`;
      const label = `Armor Locked · ${used}/${limit} Trades`;
      recordBlock(reason, label, true);
      checks.push({
        id: "maxDailyTrades",
        label: "Max Daily Trades",
        status: "block",
        detail: `${used}/${limit} used`,
      });
    } else {
      checks.push({
        id: "maxDailyTrades",
        label: "Max Daily Trades",
        status: exceeded ? "warn" : "pass",
        detail: exceeded ? `${used}/${limit} (Reduce-Only)` : `${used}/${limit} used`,
      });
    }
  } else {
    checks.push({
      id: "maxDailyTrades",
      label: "Max Daily Trades",
      status: "off",
      detail: "Disabled",
    });
  }

  // 2. Max Lot Size Lock
  if (config.maxLotSize.enabled) {
    const maxLot = config.maxLotSize.maxLot;
    const qty = ctx?.quantity ?? 0;
    const exceeded = qty > maxLot;
    if (exceeded && !bypassForSafeExit) {
      const reason = `Order lot (${qty}) exceeds locked Max Lot Size (${maxLot}). Reduce quantity to <= ${maxLot}.`;
      const label = `Armor Blocked · Max Lot ${maxLot}`;
      recordBlock(reason, label, false);
      checks.push({
        id: "maxLotSize",
        label: "Max Lot Size",
        status: "block",
        detail: `${qty} > ${maxLot}`,
      });
    } else {
      checks.push({
        id: "maxLotSize",
        label: "Max Lot Size",
        status: "pass",
        detail: qty > 0 ? `${qty} / ${maxLot}` : `Cap ${maxLot}`,
      });
    }
  } else {
    checks.push({
      id: "maxLotSize",
      label: "Max Lot Size",
      status: "off",
      detail: "Disabled",
    });
  }

  // 3. Daily Loss Limit %
  if (config.dailyLossLimitPct.enabled) {
    const maxLoss = config.dailyLossLimitPct.maxPct;
    const breached = dailyPnlPct !== null && dailyPnlPct <= -maxLoss;
    if (breached && !bypassForSafeExit) {
      const reason = `Daily loss limit hit (${dailyPnlPct.toFixed(2)}% vs -${maxLoss}% max).`;
      const label = `Armor Locked · Loss Limit (-${maxLoss}%)`;
      recordBlock(reason, label, true);
      checks.push({
        id: "dailyLossLimitPct",
        label: "Daily Loss Limit",
        status: "block",
        detail: `${dailyPnlPct.toFixed(2)}% / -${maxLoss}%`,
      });
    } else {
      checks.push({
        id: "dailyLossLimitPct",
        label: "Daily Loss Limit",
        status: breached ? "warn" : "pass",
        detail:
          dailyPnlPct !== null
            ? `${dailyPnlPct >= 0 ? "+" : ""}${dailyPnlPct.toFixed(2)}% / -${maxLoss}%`
            : `Max -${maxLoss}%`,
      });
    }
  } else {
    checks.push({
      id: "dailyLossLimitPct",
      label: "Daily Loss Limit",
      status: "off",
      detail: "Disabled",
    });
  }

  // 4. Consecutive-Loss Cooldown
  if (config.lossCooldown.enabled) {
    const active = cooldownRemainingSec > 0;
    if (active && !bypassForSafeExit) {
      const mins = Math.ceil(cooldownRemainingSec / 60);
      const reason = `Loss cooldown active (${mins}m remaining after ${config.lossCooldown.afterLosses} losses).`;
      const label = `Armor Locked · Cooldown (${mins}m)`;
      recordBlock(reason, label, true);
      checks.push({
        id: "lossCooldown",
        label: "Loss Cooldown",
        status: "block",
        detail: `${mins}m left`,
      });
    } else {
      checks.push({
        id: "lossCooldown",
        label: "Loss Cooldown",
        status: "pass",
        detail: `${effectiveLedger.consecutiveLosses}/${config.lossCooldown.afterLosses} streak`,
      });
    }
  } else {
    checks.push({
      id: "lossCooldown",
      label: "Loss Cooldown",
      status: "off",
      detail: "Disabled",
    });
  }

  // 5. Max Leverage Cap
  if (config.maxLeverage.enabled) {
    const lev = ctx?.effectiveLeverage ?? null;
    const exceeded = lev !== null && lev > config.maxLeverage.max;
    if (exceeded && !bypassForSafeExit) {
      const reason = `Leverage ${lev.toFixed(1)}x exceeds Armor cap (${config.maxLeverage.max}x).`;
      const label = `Armor Blocked · Max ${config.maxLeverage.max}x Lev`;
      recordBlock(reason, label, false);
      checks.push({
        id: "maxLeverage",
        label: "Max Leverage",
        status: "block",
        detail: `${lev.toFixed(1)}x > ${config.maxLeverage.max}x`,
      });
    } else {
      checks.push({
        id: "maxLeverage",
        label: "Max Leverage",
        status: "pass",
        detail:
          lev !== null ? `${lev.toFixed(1)}x / ${config.maxLeverage.max}x` : `Cap ${config.maxLeverage.max}x`,
      });
    }
  } else {
    checks.push({
      id: "maxLeverage",
      label: "Max Leverage",
      status: "off",
      detail: "Disabled",
    });
  }

  // 6. Mandatory Stop-Loss
  if (config.requireStopLoss.enabled) {
    const refPrice = ctx?.entryPrice ?? ctx?.markPrice ?? null;
    const sl = ctx?.stopLossPrice ?? null;
    const hasSl = sl !== null && sl > 0;
    const sideValid =
      hasSl && refPrice !== null && refPrice > 0
        ? ctx?.side === "BUY"
          ? sl < refPrice
          : sl > refPrice
        : hasSl;

    if ((!hasSl || !sideValid) && !bypassForSafeExit && ctx !== null) {
      const reason = !hasSl
        ? "Mandatory Stop-Loss is enabled. Set a Stop-Loss price before submitting."
        : ctx.side === "BUY"
          ? "Stop-Loss for a Long order must be below entry/mark price."
          : "Stop-Loss for a Short order must be above entry/mark price.";
      const label = !hasSl
        ? "Armor Blocked · Stop-Loss Required"
        : "Armor Blocked · Invalid Stop-Loss";
      recordBlock(reason, label, false);
      checks.push({
        id: "requireStopLoss",
        label: "Mandatory Stop-Loss",
        status: "block",
        detail: !hasSl ? "Missing SL" : "Invalid side",
      });
    } else {
      checks.push({
        id: "requireStopLoss",
        label: "Mandatory Stop-Loss",
        status: hasSl ? "pass" : "warn",
        detail: hasSl ? `SL @ ${sl}` : "Required on entry",
      });
    }
  } else {
    checks.push({
      id: "requireStopLoss",
      label: "Mandatory Stop-Loss",
      status: "off",
      detail: "Disabled",
    });
  }

  // 7. Max Risk Per Trade %
  if (config.maxRiskPerTradePct.enabled) {
    const refPrice = ctx?.entryPrice ?? ctx?.markPrice ?? null;
    const sl = ctx?.stopLossPrice ?? null;
    const qty = ctx?.quantity ?? 0;
    const equity = ctx?.totalCollateral ?? 0;

    if (ctx && !bypassForSafeExit && qty > 0) {
      if (sl === null || sl <= 0 || refPrice === null || refPrice <= 0) {
        const reason = `Max risk (${config.maxRiskPerTradePct.maxPct}%) requires a Stop-Loss to size risk.`;
        recordBlock(reason, "Armor Blocked · Set SL for Risk%", false);
        checks.push({
          id: "maxRiskPerTradePct",
          label: "Max Risk / Trade",
          status: "block",
          detail: "Needs SL",
        });
      } else if (equity > 0) {
        const riskUsd = Math.abs(refPrice - sl) * qty;
        const riskPct = (riskUsd / equity) * 100;
        if (riskPct > config.maxRiskPerTradePct.maxPct) {
          const reason = `Order risk ${riskPct.toFixed(2)}% exceeds ${config.maxRiskPerTradePct.maxPct}% cap.`;
          recordBlock(reason, `Armor Blocked · Risk > ${config.maxRiskPerTradePct.maxPct}%`, false);
          checks.push({
            id: "maxRiskPerTradePct",
            label: "Max Risk / Trade",
            status: "block",
            detail: `${riskPct.toFixed(2)}% > ${config.maxRiskPerTradePct.maxPct}%`,
          });
        } else {
          checks.push({
            id: "maxRiskPerTradePct",
            label: "Max Risk / Trade",
            status: "pass",
            detail: `${riskPct.toFixed(2)}% / ${config.maxRiskPerTradePct.maxPct}%`,
          });
        }
      } else {
        checks.push({
          id: "maxRiskPerTradePct",
          label: "Max Risk / Trade",
          status: "pass",
          detail: `Cap ${config.maxRiskPerTradePct.maxPct}%`,
        });
      }
    } else {
      checks.push({
        id: "maxRiskPerTradePct",
        label: "Max Risk / Trade",
        status: "pass",
        detail: `Cap ${config.maxRiskPerTradePct.maxPct}%`,
      });
    }
  } else {
    checks.push({
      id: "maxRiskPerTradePct",
      label: "Max Risk / Trade",
      status: "off",
      detail: "Disabled",
    });
  }

  // 8. Max Concurrent Open Positions
  if (config.maxOpenPositions.enabled) {
    const openCount = ctx?.openPositionsCount ?? 0;
    const openingNewSymbol =
      ctx !== null &&
      ctx.currentPositionQty === 0 &&
      !ctx.openPositionSymbols.includes(ctx.symbol);

    if (openingNewSymbol && openCount >= config.maxOpenPositions.max && !bypassForSafeExit) {
      const reason = `Max concurrent open positions reached (${openCount}/${config.maxOpenPositions.max}).`;
      recordBlock(reason, `Armor Blocked · Max ${config.maxOpenPositions.max} Positions`, false);
      checks.push({
        id: "maxOpenPositions",
        label: "Max Open Positions",
        status: "block",
        detail: `${openCount}/${config.maxOpenPositions.max} open`,
      });
    } else {
      checks.push({
        id: "maxOpenPositions",
        label: "Max Open Positions",
        status: "pass",
        detail: `${openCount}/${config.maxOpenPositions.max} open`,
      });
    }
  } else {
    checks.push({
      id: "maxOpenPositions",
      label: "Max Open Positions",
      status: "off",
      detail: "Disabled",
    });
  }

  return {
    blocked: firstBlockReason !== null,
    hardLocked,
    isReduceOnlyExit,
    tradesUsed: effectiveLedger.tradesUsed,
    tradesLimit: config.maxDailyTrades.enabled ? config.maxDailyTrades.limit : null,
    primaryReason: firstBlockReason,
    blockButtonLabel: firstBlockLabel ?? "Armor Blocked",
    dailyPnlUsd,
    dailyPnlPct,
    cooldownRemainingSec,
    checks,
  };
}

class ArmorStore {
  private networkId: DexNetworkId = readInitialNetwork();
  private accountId = "";
  private walletAddress = "";
  private scopeKey = `${this.networkId}::guest`;
  private config: ArmorRulesConfig = loadConfigForScope(this.scopeKey, this.networkId);
  private ledger: ArmorDailyLedger = loadLedgerForScope(this.scopeKey);
  private orderContext: ArmorOrderContext | null = null;
  private listeners = new Set<() => void>();
  private cachedSnapshot: ArmorStoreSnapshot | null = null;

  constructor() {
    this.rebuildSnapshot();
  }

  private computeScopeKey(networkId: DexNetworkId, accountId: string, walletAddress: string): string {
    const identity = accountId.trim() || walletAddress.trim().toLowerCase() || "guest";
    return `${networkId}::${identity}`;
  }

  private formatAccountLabel(): string {
    if (this.walletAddress) {
      return `${this.walletAddress.slice(0, 6)}…${this.walletAddress.slice(-4)}`;
    }
    if (this.accountId) {
      return `${this.accountId.slice(0, 8)}…`;
    }
    return "Local Session";
  }

  private ensureCurrentUtcDay(): boolean {
    const today = getUtcDateKey();
    if (this.ledger.dateKey !== today) {
      this.ledger = createEmptyLedger(today);
      saveLedgerForScope(this.scopeKey, this.ledger);
      return true;
    }
    return false;
  }

  private rebuildSnapshot(): void {
    this.ensureCurrentUtcDay();
    const evaluation = evaluateArmorRules(this.config, this.ledger, this.orderContext);
    this.cachedSnapshot = {
      scopeKey: this.scopeKey,
      networkId: this.networkId,
      accountLabel: this.formatAccountLabel(),
      config: this.config,
      ledger: this.ledger,
      orderContext: this.orderContext,
      evaluation,
    };
  }

  private emit(): void {
    this.rebuildSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): ArmorStoreSnapshot => {
    const today = getUtcDateKey();
    if (!this.cachedSnapshot || this.ledger.dateKey !== today) {
      this.rebuildSnapshot();
    }
    return this.cachedSnapshot!;
  };

  setIdentity(networkId: DexNetworkId, accountId?: string, walletAddress?: string): void {
    const nextNet = networkId;
    const nextAcct = accountId ?? "";
    const nextWallet = walletAddress ?? "";
    const nextScope = this.computeScopeKey(nextNet, nextAcct, nextWallet);

    if (
      nextNet === this.networkId &&
      nextAcct === this.accountId &&
      nextWallet === this.walletAddress &&
      nextScope === this.scopeKey
    ) {
      return;
    }

    this.networkId = nextNet;
    this.accountId = nextAcct;
    this.walletAddress = nextWallet;
    this.scopeKey = nextScope;
    this.config = loadConfigForScope(nextScope, nextNet);
    this.ledger = loadLedgerForScope(nextScope);
    this.emit();
  }

  setOrderContext(ctx: ArmorOrderContext): void {
    const prev = this.orderContext;
    if (
      prev &&
      prev.symbol === ctx.symbol &&
      prev.side === ctx.side &&
      prev.orderType === ctx.orderType &&
      prev.quantity === ctx.quantity &&
      prev.entryPrice === ctx.entryPrice &&
      prev.markPrice === ctx.markPrice &&
      prev.stopLossPrice === ctx.stopLossPrice &&
      prev.reduceOnly === ctx.reduceOnly &&
      prev.effectiveLeverage === ctx.effectiveLeverage &&
      prev.currentPositionQty === ctx.currentPositionQty &&
      prev.openPositionsCount === ctx.openPositionsCount &&
      prev.totalCollateral === ctx.totalCollateral &&
      prev.dailyRealizedPnl === ctx.dailyRealizedPnl &&
      prev.unrealizedPnl === ctx.unrealizedPnl &&
      prev.canTrade === ctx.canTrade &&
      prev.openPositionSymbols.join(",") === ctx.openPositionSymbols.join(",")
    ) {
      return;
    }

    this.orderContext = ctx;
    this.emit();
  }

  updateConfig(
    updater: (prev: ArmorRulesConfig) => ArmorRulesConfig,
  ): { ok: boolean; error?: string } {
    const now = Date.now();
    const locked = isTimeLockActive(this.config, now);
    const nextRaw = updater(this.config);
    const next = normalizeConfig(nextRaw);

    if (locked) {
      const loosened =
        (this.config.maxDailyTrades.enabled &&
          (!next.maxDailyTrades.enabled || next.maxDailyTrades.limit > this.config.maxDailyTrades.limit)) ||
        (this.config.maxLotSize.enabled &&
          (!next.maxLotSize.enabled || next.maxLotSize.maxLot > this.config.maxLotSize.maxLot)) ||
        (this.config.maxLotSize.locked && !next.maxLotSize.locked) ||
        (this.config.maxLeverage.enabled &&
          (!next.maxLeverage.enabled || next.maxLeverage.max > this.config.maxLeverage.max)) ||
        (this.config.requireStopLoss.enabled && !next.requireStopLoss.enabled) ||
        (this.config.maxRiskPerTradePct.enabled &&
          (!next.maxRiskPerTradePct.enabled || next.maxRiskPerTradePct.maxPct > this.config.maxRiskPerTradePct.maxPct)) ||
        (this.config.dailyLossLimitPct.enabled &&
          (!next.dailyLossLimitPct.enabled || next.dailyLossLimitPct.maxPct > this.config.dailyLossLimitPct.maxPct)) ||
        (this.config.maxOpenPositions.enabled &&
          (!next.maxOpenPositions.enabled || next.maxOpenPositions.max > this.config.maxOpenPositions.max)) ||
        (this.config.lossCooldown.enabled && !next.lossCooldown.enabled) ||
        (!this.config.allowReduceOnlyExit && next.allowReduceOnlyExit);

      if (loosened) {
        return {
          ok: false,
          error: "Zero-Override Time-Lock is active. Rules can only be tightened until lock expires.",
        };
      }
    }

    this.config = next;
    saveConfigForScope(this.scopeKey, next);
    if (this.scopeKey !== `${this.networkId}::guest`) {
      const guestExisting = localStorage.getItem(`${CONFIG_STORAGE_PREFIX}${this.networkId}::guest`);
      if (!guestExisting) {
        saveConfigForScope(`${this.networkId}::guest`, next);
      }
    }
    this.emit();
    return { ok: true };
  }

  lockLotSize(lotValue: number): { ok: boolean; maxLot: number; error?: string } {
    const safeLot = clampLot(lotValue, 0.0001, 100000, this.config.maxLotSize.maxLot);
    if (
      isTimeLockActive(this.config) &&
      this.config.maxLotSize.enabled &&
      safeLot > this.config.maxLotSize.maxLot
    ) {
      return {
        ok: false,
        maxLot: this.config.maxLotSize.maxLot,
        error: "Time-Lock is active: cannot raise locked Max Lot Size.",
      };
    }
    const res = this.updateConfig((prev) => ({
      ...prev,
      maxLotSize: {
        enabled: true,
        maxLot: safeLot,
        locked: true,
      },
    }));
    return { ok: res.ok, maxLot: safeLot, error: res.error };
  }

  unlockLotSize(): { ok: boolean; error?: string } {
    if (isTimeLockActive(this.config)) {
      return {
        ok: false,
        error: "Cannot unlock Lot Size while Zero-Override Commitment Lock is active.",
      };
    }
    return this.updateConfig((prev) => ({
      ...prev,
      maxLotSize: {
        ...prev.maxLotSize,
        locked: false,
      },
    }));
  }

  engageTimeLock(durationMs: number): void {
    const target = Date.now() + durationMs;
    const nextUntil = this.config.lockUntil ? Math.max(this.config.lockUntil, target) : target;
    this.config = { ...this.config, lockUntil: nextUntil };
    saveConfigForScope(this.scopeKey, this.config);
    this.emit();
  }

  toggleSessionFreeze(): { ok: boolean; frozen?: boolean; error?: string } {
    this.ensureCurrentUtcDay();
    if (this.ledger.manualFrozen && isTimeLockActive(this.config)) {
      return {
        ok: false,
        error: "Cannot unfreeze session while Zero-Override Time-Lock is active.",
      };
    }

    const nextFrozen = !this.ledger.manualFrozen;
    this.ledger = {
      ...this.ledger,
      manualFrozen: nextFrozen,
    };
    saveLedgerForScope(this.scopeKey, this.ledger);
    this.emit();
    return { ok: true, frozen: nextFrozen };
  }

  recordTradeExecution(entry: Omit<ArmorTradeLogEntry, "id">): void {
    this.ensureCurrentUtcDay();
    const orderId = entry.orderId || `local-${entry.timestamp}-${Math.random().toString(36).slice(2, 7)}`;
    if (this.ledger.countedOrderIds.includes(orderId)) {
      return;
    }

    const isReduceOnly = entry.status === "REDUCE_ONLY";
    const nextTradesUsed = isReduceOnly ? this.ledger.tradesUsed : this.ledger.tradesUsed + 1;
    const logItem: ArmorTradeLogEntry = {
      ...entry,
      orderId,
      id: `${orderId}-${entry.timestamp}`,
    };

    this.ledger = {
      ...this.ledger,
      tradesUsed: nextTradesUsed,
      countedOrderIds: [...this.ledger.countedOrderIds, orderId].slice(-300),
      tradeLog: [logItem, ...this.ledger.tradeLog].slice(0, 100),
    };
    saveLedgerForScope(this.scopeKey, this.ledger);
    this.emit();
  }

  syncExternalOrders(
    orders: Array<{
      order_id?: string | number;
      symbol?: string;
      side?: string;
      type?: string;
      order_type?: string;
      quantity?: number;
      executed?: number;
      price?: number | null;
      reduce_only?: boolean;
      created_time?: number;
      updated_time?: number;
      status?: string;
    }>,
  ): void {
    this.ensureCurrentUtcDay();
    const todayStart = new Date(`${this.ledger.dateKey}T00:00:00.000Z`).getTime();
    const cutoff = Math.max(todayStart, this.ledger.counterResetAt);

    let changed = false;
    const seen = new Set(this.ledger.countedOrderIds);
    const addedLogs: ArmorTradeLogEntry[] = [];
    let addedTrades = 0;

    for (const o of orders) {
      const rawId = o.order_id !== undefined && o.order_id !== null ? String(o.order_id) : "";
      if (!rawId || seen.has(rawId)) continue;

      const ts = o.created_time ?? o.updated_time ?? 0;
      if (ts > 0 && ts < cutoff) continue;

      const status = String(o.status ?? "").toUpperCase();
      const executed = Number(o.executed ?? 0);
      if (status === "REJECTED") continue;
      if (status === "CANCELLED" && executed <= 0) continue;

      seen.add(rawId);
      const isReduce = Boolean(o.reduce_only);
      if (!isReduce) {
        addedTrades += 1;
      }

      addedLogs.push({
        id: `${rawId}-${ts || Date.now()}`,
        orderId: rawId,
        timestamp: ts || Date.now(),
        symbol: o.symbol || "PERP",
        side: o.side === "SELL" ? "SELL" : "BUY",
        orderType: String(o.type || o.order_type || "MARKET"),
        quantity: Number(o.quantity ?? executed ?? 0),
        price: o.price !== undefined && o.price !== null ? Number(o.price) : null,
        leverage: null,
        hasStopLoss: false,
        status: isReduce ? "REDUCE_ONLY" : "EXECUTED",
      });
      changed = true;
    }

    if (changed) {
      this.ledger = {
        ...this.ledger,
        tradesUsed: this.ledger.tradesUsed + addedTrades,
        countedOrderIds: Array.from(seen).slice(-300),
        tradeLog: [...addedLogs, ...this.ledger.tradeLog]
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 100),
      };
      saveLedgerForScope(this.scopeKey, this.ledger);
      this.emit();
    }
  }

  recordRealizedOutcome(pnlUsd: number): void {
    this.ensureCurrentUtcDay();
    if (!Number.isFinite(pnlUsd) || pnlUsd === 0) return;

    let consecutiveLosses = pnlUsd < 0 ? this.ledger.consecutiveLosses + 1 : 0;
    let cooldownUntil = this.ledger.cooldownUntil;

    if (
      this.config.lossCooldown.enabled &&
      consecutiveLosses >= this.config.lossCooldown.afterLosses
    ) {
      cooldownUntil = Date.now() + this.config.lossCooldown.minutes * 60_000;
      consecutiveLosses = 0;
    }

    this.ledger = {
      ...this.ledger,
      consecutiveLosses,
      cooldownUntil,
    };
    saveLedgerForScope(this.scopeKey, this.ledger);
    this.emit();
  }

  resetTodayCounter(): { ok: boolean; error?: string } {
    if (isTimeLockActive(this.config)) {
      return {
        ok: false,
        error: "Cannot reset today's counter while Zero-Override Time-Lock is active.",
      };
    }

    this.ledger = {
      ...createEmptyLedger(),
      counterResetAt: Date.now(),
    };
    saveLedgerForScope(this.scopeKey, this.ledger);
    this.emit();
    return { ok: true };
  }

  refreshTick(): void {
    this.emit();
  }
}

export const armorStore = new ArmorStore();

export function useArmorStore(): ArmorStoreSnapshot {
  return useSyncExternalStore(armorStore.subscribe, armorStore.getSnapshot, armorStore.getSnapshot);
}
