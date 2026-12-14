import React, { useCallback, useEffect, useMemo } from "react";
import { createInterceptor, toast, type OrderlyPlugin } from "@orderly.network/ui";
import {
  useAccount,
  useCollateral,
  useConfig,
  useOrderStream,
  usePositionStream,
  useStatisticsDaily,
  type SubmitOrderOptions,
} from "@orderly.network/hooks";
import { AccountStatusEnum, type OrderlyOrder } from "@orderly.network/types";
import { Lock, ShieldAlert, ShieldCheck, SlidersHorizontal } from "lucide-react";
import type { DexNetworkId } from "../config/dexConfig";
import {
  armorStore,
  evaluateArmorRules,
  getUtcDateKey,
  isPositionReducingOrder,
  useArmorStore,
  type ArmorOrderContext,
} from "./armorStore";

interface OrderEntryInterceptProps {
  side: "BUY" | "SELL";
  type: string;
  formattedOrder: Partial<OrderlyOrder>;
  currentLeverage: number | null;
  symbolLeverage?: number;
  estLeverage: number | null;
  freeCollateral: number;
  canTrade: boolean;
  symbol: string;
  walletAddress?: string;
  currentPosition: number;
  markPrice?: number;
  submit: (options?: SubmitOrderOptions) => Promise<{
    success: boolean;
    data: Record<string, unknown>;
    message?: string;
    timestamp: number;
  }>;
  [key: string]: unknown;
}

interface SubmitSectionInterceptProps {
  buttonLabel: string;
  side: "BUY" | "SELL";
  canTrade: boolean;
  isMutating: boolean;
  onSubmit: () => void;
  assetInfo: {
    symbol: string;
    side: "BUY" | "SELL";
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const OrderEntryInterceptor = createInterceptor("OrderEntry", (Original, rawProps) => {
  const props = rawProps as unknown as OrderEntryInterceptProps;
  const networkId = useConfig<DexNetworkId>("networkId", "testnet");
  const { account, state } = useAccount();
  const isSignedIn = state.status >= AccountStatusEnum.SignedIn;

  const { totalCollateral, unsettledPnL } = useCollateral({ dp: 4 });
  const [{ rows: positionRows }] = usePositionStream("all", {
    includedPendingOrder: false,
  });

  const todayKey = getUtcDateKey();
  const [dailyStats] = useStatisticsDaily(
    { startDate: todayKey, endDate: todayKey },
    { ignoreAggregation: false },
  );

  const [todayOrders] = useOrderStream(
    { size: 50 },
    { enabled: isSignedIn, keeplive: false },
  );

  useEffect(() => {
    const resolvedNetwork: DexNetworkId = networkId === "mainnet" ? "mainnet" : "testnet";
    armorStore.setIdentity(resolvedNetwork, account?.accountId, state.address || props.walletAddress);
  }, [networkId, account?.accountId, state.address, props.walletAddress]);

  useEffect(() => {
    if (!isSignedIn || !Array.isArray(todayOrders) || todayOrders.length === 0) return;
    armorStore.syncExternalOrders(todayOrders);
  }, [isSignedIn, todayOrders]);

  const openPositions = useMemo(
    () => (positionRows ?? []).filter((row) => Math.abs(Number(row.position_qty ?? 0)) > 0),
    [positionRows],
  );

  const openPositionSymbols = useMemo(
    () => openPositions.map((row) => row.symbol).filter(Boolean),
    [openPositions],
  );

  const dailyRealizedPnl = useMemo(() => {
    if (!Array.isArray(dailyStats) || dailyStats.length === 0) return 0;
    const todayEntry =
      dailyStats.find((d) => String(d?.date ?? "").startsWith(todayKey)) ?? dailyStats[0];
    return toFiniteNumber(todayEntry?.pnl) ?? 0;
  }, [dailyStats, todayKey]);

  const order = props.formattedOrder ?? {};
  const quantity = toFiniteNumber(order.order_quantity) ?? 0;
  const entryPrice = toFiniteNumber(order.order_price) ?? toFiniteNumber(props.markPrice);
  const markPrice = toFiniteNumber(props.markPrice);
  const stopLossPrice = toFiniteNumber(order.sl_trigger_price);
  const reduceOnly = Boolean(order.reduce_only);
  const effectiveLeverage =
    toFiniteNumber(props.estLeverage) ??
    toFiniteNumber(props.symbolLeverage) ??
    toFiniteNumber(props.currentLeverage);

  const orderContext: ArmorOrderContext = useMemo(
    () => ({
      symbol: props.symbol,
      side: props.side,
      orderType: String(props.type ?? order.order_type ?? "MARKET"),
      quantity,
      entryPrice,
      markPrice,
      stopLossPrice,
      reduceOnly,
      effectiveLeverage,
      currentPositionQty: Number(props.currentPosition ?? 0),
      openPositionsCount: openPositions.length,
      openPositionSymbols,
      totalCollateral: Number(totalCollateral ?? 0),
      dailyRealizedPnl,
      unrealizedPnl: Number(unsettledPnL ?? 0),
      canTrade: Boolean(props.canTrade),
    }),
    [
      props.symbol,
      props.side,
      props.type,
      order.order_type,
      quantity,
      entryPrice,
      markPrice,
      stopLossPrice,
      reduceOnly,
      effectiveLeverage,
      props.currentPosition,
      openPositions.length,
      openPositionSymbols,
      totalCollateral,
      dailyRealizedPnl,
      unsettledPnL,
      props.canTrade,
    ],
  );

  useEffect(() => {
    armorStore.setOrderContext(orderContext);
  }, [orderContext]);

  const wrappedSubmit = useCallback(
    async (options?: SubmitOrderOptions) => {
      const snap = armorStore.getSnapshot();
      const evalResult = evaluateArmorRules(snap.config, snap.ledger, orderContext);

      if (evalResult.blocked) {
        toast.error(evalResult.primaryReason || "Order blocked by Impulse Armor.");
        return {
          success: false,
          data: {},
          message: evalResult.primaryReason || "Blocked by Impulse Armor",
          timestamp: Date.now(),
        };
      }

      const result = await props.submit(options);
      if (result?.success) {
        const rawData = result.data ?? {};
        const orderId = String(
          rawData.order_id ??
            rawData.algo_order_id ??
            (Array.isArray(rawData.rows) ? rawData.rows[0]?.order_id : "") ??
            `ord-${Date.now()}`,
        );

        const isReduce = isPositionReducingOrder(orderContext);
        armorStore.recordTradeExecution({
          orderId,
          timestamp: Date.now(),
          symbol: orderContext.symbol,
          side: orderContext.side,
          orderType: orderContext.orderType,
          quantity: orderContext.quantity,
          price: orderContext.entryPrice,
          leverage: orderContext.effectiveLeverage,
          hasStopLoss: (orderContext.stopLossPrice ?? 0) > 0,
          status: isReduce ? "REDUCE_ONLY" : "EXECUTED",
        });

        const updatedSnap = armorStore.getSnapshot();
        if (
          !isReduce &&
          updatedSnap.config.maxDailyTrades.enabled &&
          updatedSnap.ledger.tradesUsed >= updatedSnap.config.maxDailyTrades.limit
        ) {
          toast.error(
            `Impulse Armor engaged: ${updatedSnap.ledger.tradesUsed}/${updatedSnap.config.maxDailyTrades.limit} daily trades reached. Buy & Sell are now locked.`,
          );
        }
      }
      return result;
    },
    [orderContext, props],
  );

  return <Original {...(rawProps as Record<string, unknown>)} submit={wrappedSubmit} />;
});

const SubmitSectionInterceptor = createInterceptor(
  "Trading.OrderEntry.SubmitSection",
  (Original, rawProps) => {
    const props = rawProps as unknown as SubmitSectionInterceptProps;
    const snap = useArmorStore();
    const { config, ledger, orderContext } = snap;

    const liveContext: ArmorOrderContext | null = orderContext
      ? { ...orderContext, side: props.side, canTrade: props.canTrade }
      : null;
    const evaluation = evaluateArmorRules(config, ledger, liveContext);

    useEffect(() => {
      if (
        evaluation.cooldownRemainingSec <= 0 &&
        !(config.lockUntil && config.lockUntil > Date.now())
      ) {
        return;
      }
      const timer = window.setInterval(() => {
        armorStore.refreshTick();
      }, 15_000);
      return () => window.clearInterval(timer);
    }, [evaluation.cooldownRemainingSec, config.lockUntil]);

    const handleOpenArmor = useCallback(() => {
      if (typeof window !== "undefined") {
        window.location.hash = "/armor";
      }
    }, []);

    const shouldBlockButton = props.canTrade && evaluation.blocked;

    const overriddenProps: SubmitSectionInterceptProps = shouldBlockButton
      ? {
          ...props,
          canTrade: false,
          buttonLabel: evaluation.blockButtonLabel,
          onSubmit: () => {
            toast.error(evaluation.primaryReason || "Order blocked by Impulse Armor.");
          },
        }
      : props;

    const hasAnyRuleActive =
      ledger.manualFrozen || evaluation.checks.some((c) => c.status !== "off");
    const tradesText =
      evaluation.tradesLimit !== null
        ? `${evaluation.tradesUsed}/${evaluation.tradesLimit}`
        : `${evaluation.tradesUsed}`;

    return (
      <div
        className="w-full flex flex-col gap-2"
        data-armor-locked={shouldBlockButton ? "true" : "false"}
      >
        {hasAnyRuleActive && (
          <div
            className={`w-full rounded-md border px-2.5 py-2 text-[11px] leading-tight transition-colors ${
              evaluation.blocked
                ? "border-red-300 dark:border-red-500/40 bg-red-50/90 dark:bg-red-950/30 text-red-800 dark:text-red-200"
                : evaluation.isReduceOnlyExit &&
                    evaluation.tradesLimit !== null &&
                    evaluation.tradesUsed >= evaluation.tradesLimit
                  ? "border-amber-300 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200"
                  : "border-slate-200 dark:border-slate-700/70 bg-slate-50 dark:bg-[#0D131F] text-slate-700 dark:text-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {evaluation.blocked ? (
                  evaluation.hardLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />
                  )
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#0B429C] dark:text-blue-400" />
                )}
                <span className="font-semibold tracking-tight whitespace-nowrap">Armor</span>
                <span className="text-slate-400 dark:text-slate-500">·</span>
                <span className="font-mono tabular-nums whitespace-nowrap">
                  Trades {tradesText}
                </span>
                {config.maxLotSize.enabled && (
                  <>
                    <span className="text-slate-400 dark:text-slate-500">·</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      Lot ≤ {config.maxLotSize.maxLot}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    evaluation.blocked
                      ? "text-red-700 dark:text-red-300"
                      : evaluation.isReduceOnlyExit &&
                          evaluation.tradesLimit !== null &&
                          evaluation.tradesUsed >= evaluation.tradesLimit
                        ? "text-amber-700 dark:text-amber-300"
                        : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {evaluation.blocked
                    ? evaluation.hardLocked
                      ? "BUY & SELL LOCKED"
                      : "BLOCKED"
                    : evaluation.isReduceOnlyExit &&
                        evaluation.tradesLimit !== null &&
                        evaluation.tradesUsed >= evaluation.tradesLimit
                      ? "REDUCE-ONLY"
                      : "ARMED"}
                </span>
                <button
                  type="button"
                  onClick={handleOpenArmor}
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-[#0B429C] dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  Rules
                </button>
              </div>
            </div>

            {evaluation.blocked && evaluation.primaryReason && (
              <p className="mt-1.5 text-[11px] text-red-700 dark:text-red-300 font-medium">
                {evaluation.primaryReason}
              </p>
            )}
          </div>
        )}

        <Original {...(overriddenProps as Record<string, unknown>)} />
      </div>
    );
  },
);

export const impulseArmorPlugin: OrderlyPlugin = {
  id: "impulse-armor-risk-engine",
  name: "Impulse Armor Discipline Engine",
  version: "1.1.0",
  interceptors: [OrderEntryInterceptor, SubmitSectionInterceptor],
};
