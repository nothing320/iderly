import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  ColorType,
  LineStyle,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type CandlestickData,
  type HistogramData,
  type Time,
} from "lightweight-charts";
import {
  useMarkPriceBySymbol,
  usePositionStream,
  useTickerStream,
} from "@orderly.network/hooks";
import {
  ORDERLY_REST_BASE,
  type DexNetworkId,
  type DexThemeMode,
} from "../config/dexConfig";

interface OrderlyKlineChartProps {
  symbol: string;
  networkId: DexNetworkId;
  theme: DexThemeMode;
}

type IntervalOption = {
  label: string;
  resolution: string;
  seconds: number;
  bars: number;
};

const INTERVALS: IntervalOption[] = [
  { label: "1m", resolution: "1m", seconds: 60, bars: 240 },
  { label: "5m", resolution: "5m", seconds: 300, bars: 240 },
  { label: "15m", resolution: "15m", seconds: 900, bars: 220 },
  { label: "1h", resolution: "1h", seconds: 3600, bars: 200 },
  { label: "4h", resolution: "4h", seconds: 14400, bars: 180 },
  { label: "1D", resolution: "1d", seconds: 86400, bars: 180 },
];

interface TvHistoryResponse {
  s: string;
  t?: number[];
  o?: number[];
  h?: number[];
  l?: number[];
  c?: number[];
  v?: number[];
  errmsg?: string;
}

function getChartThemeOptions(theme: DexThemeMode) {
  if (theme === "dark") {
    return {
      layout: {
        background: { type: ColorType.Solid, color: "#0E131D" },
        textColor: "#94A3B8",
      },
      grid: {
        vertLines: { color: "rgba(148, 163, 184, 0.06)" },
        horzLines: { color: "rgba(148, 163, 184, 0.06)" },
      },
      crosshair: {
        vertLine: { color: "rgba(59, 130, 246, 0.45)", width: 1 as const, labelBackgroundColor: "#1E293B" },
        horzLine: { color: "rgba(59, 130, 246, 0.45)", width: 1 as const, labelBackgroundColor: "#1E293B" },
      },
      rightPriceScale: {
        borderColor: "rgba(148, 163, 184, 0.14)",
      },
      timeScale: {
        borderColor: "rgba(148, 163, 184, 0.14)",
      },
    };
  }

  return {
    layout: {
      background: { type: ColorType.Solid, color: "#FFFFFF" },
      textColor: "#475569",
    },
    grid: {
      vertLines: { color: "rgba(15, 23, 42, 0.05)" },
      horzLines: { color: "rgba(15, 23, 42, 0.05)" },
    },
    crosshair: {
      vertLine: { color: "rgba(11, 66, 156, 0.35)", width: 1 as const, labelBackgroundColor: "#0B429C" },
      horzLine: { color: "rgba(11, 66, 156, 0.35)", width: 1 as const, labelBackgroundColor: "#0B429C" },
    },
    rightPriceScale: {
      borderColor: "rgba(15, 23, 42, 0.10)",
    },
    timeScale: {
      borderColor: "rgba(15, 23, 42, 0.10)",
    },
  };
}

function formatChartPrice(price: number): string {
  if (!Number.isFinite(price)) return "--";
  const abs = Math.abs(price);
  if (abs >= 1000) return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (abs >= 10) return price.toFixed(3);
  if (abs >= 1) return price.toFixed(4);
  return price.toFixed(6);
}

export const OrderlyKlineChart: React.FC<OrderlyKlineChartProps> = ({
  symbol,
  networkId,
  theme,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const markPriceLineRef = useRef<IPriceLine | null>(null);
  const entryPriceLineRef = useRef<IPriceLine | null>(null);
  const lastCandleRef = useRef<CandlestickData<Time> | null>(null);

  const [interval, setIntervalOption] = useState<IntervalOption>(INTERVALS[2]);
  const [showMarkLine, setShowMarkLine] = useState<boolean>(true);
  const [showEntryLine, setShowEntryLine] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [ohlcPreview, setOhlcPreview] = useState<{
    open: number;
    high: number;
    low: number;
    close: number;
  } | null>(null);

  const ticker = useTickerStream(symbol);
  const markPriceFromHook = useMarkPriceBySymbol(symbol);
  const [{ rows: positionRows }] = usePositionStream(symbol, {
    includedPendingOrder: false,
  });

  const activePosition = useMemo(() => {
    if (!Array.isArray(positionRows)) return null;
    return (
      positionRows.find(
        (row) => row.symbol === symbol && Math.abs(Number(row.position_qty ?? 0)) > 0,
      ) ?? null
    );
  }, [positionRows, symbol]);

  const resolvedMarkPrice = useMemo(() => {
    const hookVal = Number(markPriceFromHook);
    if (Number.isFinite(hookVal) && hookVal > 0) return hookVal;
    const tickerVal = Number(ticker?.mark_price);
    if (Number.isFinite(tickerVal) && tickerVal > 0) return tickerVal;
    const posVal = Number(activePosition?.mark_price);
    if (Number.isFinite(posVal) && posVal > 0) return posVal;
    return null;
  }, [markPriceFromHook, ticker?.mark_price, activePosition?.mark_price]);

  const positionQty = activePosition ? Number(activePosition.position_qty ?? 0) : 0;
  const entryPrice = useMemo(() => {
    if (!activePosition || Math.abs(positionQty) === 0) return null;
    const avg = Number(activePosition.average_open_price);
    return Number.isFinite(avg) && avg > 0 ? avg : null;
  }, [activePosition, positionQty]);

  const liveUnrealizedPnl = useMemo(() => {
    if (entryPrice === null || Math.abs(positionQty) === 0) return null;
    if (resolvedMarkPrice !== null) {
      return positionQty * (resolvedMarkPrice - entryPrice);
    }
    const fallbackPnl = Number(activePosition?.unrealized_pnl);
    return Number.isFinite(fallbackPnl) ? fallbackPnl : null;
  }, [entryPrice, positionQty, resolvedMarkPrice, activePosition?.unrealized_pnl]);

  // Initialize lightweight-charts v5 once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const palette = getChartThemeOptions(theme);

    const chart = createChart(el, {
      layout: {
        ...palette.layout,
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
      },
      grid: palette.grid,
      crosshair: palette.crosshair,
      rightPriceScale: palette.rightPriceScale,
      timeScale: {
        ...palette.timeScale,
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: el.clientHeight,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#15803D",
      downColor: "#DC2626",
      borderUpColor: "#15803D",
      borderDownColor: "#DC2626",
      wickUpColor: "#16A34A",
      wickDownColor: "#EF4444",
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      markPriceLineRef.current = null;
      entryPriceLineRef.current = null;
    };
  }, []);

  // Sync chart theme without recreating instance
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const palette = getChartThemeOptions(theme);
    chart.applyOptions({
      layout: {
        ...palette.layout,
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
      },
      grid: palette.grid,
      crosshair: palette.crosshair,
      rightPriceScale: palette.rightPriceScale,
      timeScale: palette.timeScale,
    });
  }, [theme]);

  const fetchCandles = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const to = Math.floor(Date.now() / 1000);
        const from = to - interval.seconds * interval.bars;
        const base = ORDERLY_REST_BASE[networkId];
        const url = `${base}/v1/tv/kline_history?symbol=${encodeURIComponent(
          symbol,
        )}&resolution=${encodeURIComponent(interval.resolution)}&from=${from}&to=${to}`;

        const res = await fetch(url, { signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as TvHistoryResponse;

        if (json.s !== "ok" || !json.t || !json.o || !json.h || !json.l || !json.c) {
          if (json.s === "no_data") {
            candleSeriesRef.current?.setData([]);
            volumeSeriesRef.current?.setData([]);
            lastCandleRef.current = null;
            setOhlcPreview(null);
            setLoading(false);
            return;
          }
          throw new Error(json.errmsg || "Unable to load market candles");
        }

        const candles: CandlestickData<Time>[] = [];
        const volumes: HistogramData<Time>[] = [];

        for (let i = 0; i < json.t.length; i++) {
          const time = json.t[i] as Time;
          const open = Number(json.o[i]);
          const high = Number(json.h[i]);
          const low = Number(json.l[i]);
          const close = Number(json.c[i]);
          const vol = Number(json.v?.[i] ?? 0);

          candles.push({ time, open, high, low, close });
          volumes.push({
            time,
            value: vol,
            color: close >= open ? "rgba(21, 128, 61, 0.28)" : "rgba(220, 38, 38, 0.28)",
          });
        }

        if (candles.length > 0) {
          candleSeriesRef.current?.setData(candles);
          volumeSeriesRef.current?.setData(volumes);
          const latest = candles[candles.length - 1];
          lastCandleRef.current = latest;
          setOhlcPreview({
            open: latest.open,
            high: latest.high,
            low: latest.low,
            close: latest.close,
          });
          chartRef.current?.timeScale().fitContent();
        }
        setLoading(false);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError((err as Error).message || "Failed to fetch chart history");
        setLoading(false);
      }
    },
    [symbol, networkId, interval],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchCandles(controller.signal);
    const poll = window.setInterval(() => {
      fetchCandles();
    }, 30000);
    return () => {
      controller.abort();
      window.clearInterval(poll);
    };
  }, [fetchCandles]);

  // Apply live price ticks from Orderly WebSocket ticker stream to the latest bar
  useEffect(() => {
    const livePrice = Number(ticker?.["24h_close"] ?? ticker?.mark_price);
    const prev = lastCandleRef.current;
    if (!livePrice || !Number.isFinite(livePrice) || !prev || !candleSeriesRef.current) {
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const bucketTime = (Math.floor(nowSec / interval.seconds) * interval.seconds) as Time;
    const prevTime = Number(prev.time);

    const updated: CandlestickData<Time> =
      Number(bucketTime) > prevTime
        ? {
            time: bucketTime,
            open: prev.close,
            high: Math.max(prev.close, livePrice),
            low: Math.min(prev.close, livePrice),
            close: livePrice,
          }
        : {
            time: prev.time,
            open: prev.open,
            high: Math.max(prev.high, livePrice),
            low: Math.min(prev.low, livePrice),
            close: livePrice,
          };

    lastCandleRef.current = updated;
    candleSeriesRef.current.update(updated);
    setOhlcPreview({
      open: updated.open,
      high: updated.high,
      low: updated.low,
      close: updated.close,
    });
  }, [ticker, interval.seconds]);

  // Sync live Mark Price horizontal reference line (Orderly PnL reference)
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    if (!showMarkLine || resolvedMarkPrice === null) {
      if (markPriceLineRef.current) {
        series.removePriceLine(markPriceLineRef.current);
        markPriceLineRef.current = null;
      }
      return;
    }

    const lineColor = theme === "dark" ? "#F59E0B" : "#D97706";
    const lineOptions = {
      price: resolvedMarkPrice,
      color: lineColor,
      lineWidth: 1 as const,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: "Mark",
      axisLabelColor: lineColor,
      axisLabelTextColor: "#FFFFFF",
    };

    if (!markPriceLineRef.current) {
      markPriceLineRef.current = series.createPriceLine(lineOptions);
    } else {
      markPriceLineRef.current.applyOptions(lineOptions);
    }
  }, [resolvedMarkPrice, showMarkLine, theme]);

  // Sync active Position Entry Price horizontal reference line
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    if (!showEntryLine || entryPrice === null || Math.abs(positionQty) === 0) {
      if (entryPriceLineRef.current) {
        series.removePriceLine(entryPriceLineRef.current);
        entryPriceLineRef.current = null;
      }
      return;
    }

    const sideLabel = positionQty > 0 ? "Long Entry" : "Short Entry";
    const pnlText =
      liveUnrealizedPnl !== null
        ? ` (${liveUnrealizedPnl >= 0 ? "+" : "-"}$${Math.abs(liveUnrealizedPnl).toFixed(2)})`
        : "";
    const lineColor = theme === "dark" ? "#3B82F6" : "#00329B";
    const labelBg =
      liveUnrealizedPnl !== null
        ? liveUnrealizedPnl >= 0
          ? "#15803D"
          : "#DC2626"
        : lineColor;

    const lineOptions = {
      price: entryPrice,
      color: lineColor,
      lineWidth: 2 as const,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: true,
      title: `${sideLabel}${pnlText}`,
      axisLabelColor: labelBg,
      axisLabelTextColor: "#FFFFFF",
    };

    if (!entryPriceLineRef.current) {
      entryPriceLineRef.current = series.createPriceLine(lineOptions);
    } else {
      entryPriceLineRef.current.applyOptions(lineOptions);
    }
  }, [entryPrice, positionQty, liveUnrealizedPnl, showEntryLine, theme]);

  return (
    <div
      data-orderly-kline-chart="true"
      className="absolute inset-0 z-[2] flex flex-col bg-white dark:bg-[#0E131D] text-slate-900 dark:text-slate-100 select-none"
    >
      {/* Compact Chart Toolbar */}
      <div className="flex items-center justify-between gap-4 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121824] shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          {INTERVALS.map((item) => {
            const active = item.resolution === interval.resolution;
            return (
              <button
                key={item.resolution}
                type="button"
                onClick={() => setIntervalOption(item)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-[#0B429C]/10 text-[#0B429C] border border-[#0B429C]/30 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/35"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 border border-transparent"
                }`}
              >
                {item.label}
              </button>
            );
          })}

          <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />

          <button
            type="button"
            onClick={() => setShowMarkLine((v) => !v)}
            title="Toggle Mark Price line (used by Orderly for Unrealized PnL)"
            className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showMarkLine
                ? "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                : "border-transparent text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Mark
          </button>

          <button
            type="button"
            onClick={() => setShowEntryLine((v) => !v)}
            title="Toggle active position Entry Price line"
            className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              showEntryLine
                ? "border-blue-500/35 bg-blue-500/10 text-[#00329B] dark:text-blue-300"
                : "border-transparent text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
            Entry
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          {resolvedMarkPrice !== null && (
            <span title="Mark Price (Unrealized PnL benchmark)">
              Mark{" "}
              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                {formatChartPrice(resolvedMarkPrice)}
              </span>
            </span>
          )}
          {entryPrice !== null && (
            <span title="Position Average Entry Price">
              Entry{" "}
              <span className="text-[#00329B] dark:text-blue-300 font-semibold">
                {formatChartPrice(entryPrice)}
              </span>
              {liveUnrealizedPnl !== null && (
                <span
                  className={`ml-1 font-semibold ${
                    liveUnrealizedPnl >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  ({liveUnrealizedPnl >= 0 ? "+" : "-"}$
                  {Math.abs(liveUnrealizedPnl).toFixed(2)})
                </span>
              )}
            </span>
          )}
          {ohlcPreview && (
            <>
              <span>
                O <span className="text-slate-900 dark:text-slate-200">{ohlcPreview.open}</span>
              </span>
              <span>
                H <span className="text-emerald-700 dark:text-emerald-400">{ohlcPreview.high}</span>
              </span>
              <span>
                L <span className="text-red-600 dark:text-red-400">{ohlcPreview.low}</span>
              </span>
              <span>
                C <span className="text-slate-900 dark:text-slate-100">{ohlcPreview.close}</span>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="relative flex-1 min-h-0">
        <div ref={containerRef} className="w-full h-full" />

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/80 dark:bg-[#0E131D]/75 pointer-events-none">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Loading {symbol} market candles...
            </div>
          </div>
        )}

        {error && !loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/95 dark:bg-[#0E131D]/90 p-4 text-center">
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
            <button
              type="button"
              onClick={() => fetchCandles()}
              className="px-3 py-1.5 text-xs font-medium rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 transition-colors"
            >
              Retry Chart
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
