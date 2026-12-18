import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { api, formatPrice } from '../lib/api';
import type { Candle, MarketFeed, ThemeMode } from '../types';

interface Props {
  defaultSymbol?: string;
  theme?: ThemeMode;
}

const SYMBOLS = [
  { id: 'BTCUSDT', short: 'BTC', label: 'BTC / USDT' },
  { id: 'ETHUSDT', short: 'ETH', label: 'ETH / USDT' },
  { id: 'SOLUSDT', short: 'SOL', label: 'SOL / USDT' },
];

const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;

export function CandlestickChart({ defaultSymbol = 'BTCUSDT', theme = 'vip_dark' }: Props) {
  const [symbol, setSymbol] = useState<string>(defaultSymbol || 'BTCUSDT');
  const [interval, setIntervalVal] = useState<string>('15m');
  const [feed, setFeed] = useState<MarketFeed | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverCandle, setHoverCandle] = useState<Candle | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 340, h: 190 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (defaultSymbol) setSymbol(defaultSymbol);
  }, [defaultSymbol]);

  const loadMarket = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.get<MarketFeed>(
        `/api/market?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`,
        'public',
      );
      setFeed(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load market feed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMarket(false);
    const timer = window.setInterval(() => {
      loadMarket(true);
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, interval]);

  // Track responsive container width & height (phone-friendly compact height)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(260, Math.floor(rect.width));
      const h = Math.max(170, Math.floor(rect.height));
      setViewportSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Draw crisp responsive candlestick chart on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !feed || feed.candles.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const width = viewportSize.w;
    const height = viewportSize.h;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const isLight = theme === 'vip_white';
    const isEmerald = theme === 'royal_emerald';

    // Clear canvas matching active theme
    ctx.fillStyle = isLight ? '#FFFFFF' : isEmerald ? '#061812' : '#090F1D';
    ctx.fillRect(0, 0, width, height);

    const isCompact = width < 480;
    const padLeft = isCompact ? 8 : 12;
    const padRight = isCompact ? 62 : 74;
    const padTop = 12;
    const padBottom = 24;
    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;
    const volH = Math.floor(chartH * 0.15);
    const priceH = chartH - volH - 8;

    const candles = feed.candles;
    let minP = Infinity;
    let maxP = -Infinity;
    let maxV = 1;
    for (const c of candles) {
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
      if (c.volume > maxV) maxV = c.volume;
    }
    const spread = Math.max(maxP - minP, minP * 0.002);
    const lowBound = minP - spread * 0.08;
    const highBound = maxP + spread * 0.08;

    const priceToY = (p: number) =>
      padTop + priceH - ((p - lowBound) / (highBound - lowBound)) * priceH;

    // Subtle horizontal gridlines + price axis labels
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1;
    ctx.fillStyle = isLight ? '#475569' : '#64748B';
    ctx.font = `${isCompact ? '10px' : '11px'} "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';

    const gridSteps = 4;
    for (let i = 0; i <= gridSteps; i++) {
      const y = padTop + (priceH / gridSteps) * i;
      const pVal = highBound - ((highBound - lowBound) / gridSteps) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, Math.round(y) + 0.5);
      ctx.lineTo(width - padRight, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.fillText(formatPrice(pVal), width - padRight + 6, y + 3);
    }

    const stepX = chartW / candles.length;
    const bodyW = Math.max(2, Math.min(9, stepX * 0.64));

    // Draw candles & volume
    candles.forEach((c, idx) => {
      const xCenter = padLeft + idx * stepX + stepX / 2;
      const isUp = c.close >= c.open;
      const color = isUp ? '#10B981' : '#EF4444';

      // Volume bar
      if (c.volume > 0) {
        const vBarH = Math.max(2, (c.volume / maxV) * volH);
        ctx.fillStyle = isUp ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)';
        ctx.fillRect(xCenter - bodyW / 2, padTop + chartH - vBarH, bodyW, vBarH);
      }

      // Wick
      const yHigh = priceToY(c.high);
      const yLow = priceToY(c.low);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(xCenter, yHigh);
      ctx.lineTo(xCenter, yLow);
      ctx.stroke();

      // Candle body
      const yOpen = priceToY(c.open);
      const yClose = priceToY(c.close);
      const top = Math.min(yOpen, yClose);
      const h = Math.max(1.6, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(xCenter - bodyW / 2, top, bodyW, h);
    });

    // Latest price dashed line & tag on axis
    const last = candles[candles.length - 1];
    const lastY = priceToY(last.close);
    const isLastUp = last.close >= last.open;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = isLastUp ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
    ctx.beginPath();
    ctx.moveTo(padLeft, lastY);
    ctx.lineTo(width - padRight, lastY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = isLastUp ? '#059669' : '#DC2626';
    ctx.fillRect(width - padRight + 3, lastY - 9, padRight - 6, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${isCompact ? '10px' : '11px'} "JetBrains Mono", monospace`;
    ctx.fillText(formatPrice(last.close), width - padRight + 6, lastY + 3.5);

    // Time labels
    ctx.fillStyle = isLight ? '#475569' : '#64748B';
    ctx.font = `${isCompact ? '10px' : '11px'} "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    const labelCount = Math.max(3, Math.min(6, Math.floor(width / 100)));
    for (let i = 0; i < labelCount; i++) {
      const idx = Math.min(candles.length - 1, Math.floor((i / Math.max(1, labelCount - 1)) * (candles.length - 1)));
      const x = padLeft + idx * stepX + stepX / 2;
      const d = new Date(candles[idx].time);
      const label =
        interval === '1d'
          ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
      ctx.fillText(label, x, height - 7);
    }

    // Crosshair on hover
    if (mousePos && mousePos.x >= padLeft && mousePos.x <= width - padRight) {
      ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.28)' : 'rgba(148, 163, 184, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(mousePos.x, padTop);
      ctx.lineTo(mousePos.x, padTop + chartH);
      ctx.moveTo(padLeft, mousePos.y);
      ctx.lineTo(width - padRight, mousePos.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [feed, interval, mousePos, viewportSize, theme]);

  const handlePointerInspect = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !feed || feed.candles.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    setMousePos({ x, y });

    const isCompact = rect.width < 480;
    const padLeft = isCompact ? 8 : 12;
    const padRight = isCompact ? 62 : 74;
    const chartW = rect.width - padLeft - padRight;
    const idx = Math.floor(((x - padLeft) / chartW) * feed.candles.length);
    if (idx >= 0 && idx < feed.candles.length) {
      setHoverCandle(feed.candles[idx]);
    } else {
      setHoverCandle(null);
    }
  };

  const activeCandle = hoverCandle || (feed?.candles.length ? feed.candles[feed.candles.length - 1] : null);
  const isPositive = (feed?.change_pct ?? 0) >= 0;

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none overflow-hidden">
      {/* Transparent Demo Mode Notice when simulated data is active */}
      {feed?.is_simulated && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-500/10 border-b border-amber-500/25 px-3.5 py-1.5 text-[11px] sm:text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Demo Mode — Simulated Market Feed ({feed.source}). Not live exchange quotes.</span>
          </div>
        </div>
      )}

      {/* Top Chart Controls & Live Price Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 px-3.5 py-3 sm:px-5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center justify-between sm:justify-start flex-wrap gap-2.5 sm:gap-4">
          {/* Asset Pair Selector */}
          <div className="flex items-center gap-1 p-0.5 sm:p-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]">
            {SYMBOLS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSymbol(s.id)}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  symbol === s.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="sm:hidden">{s.short}</span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            ))}
          </div>

          {/* Live Price & Change */}
          <div className="flex items-baseline gap-2">
            <span className="text-lg sm:text-2xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
              {feed ? `$${formatPrice(feed.price)}` : '—'}
            </span>
            {feed && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs sm:text-sm font-mono tabular-nums font-medium ${
                  isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {isPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                {isPositive ? '+' : ''}
                {feed.change_pct.toFixed(2)}%
              </span>
            )}
          </div>
        </div>

        {/* Intervals & Refresh */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          {feed && (
            <div className="hidden md:flex items-center gap-2.5 text-xs text-[var(--text-secondary)] font-mono tabular-nums mr-1">
              <span>H: ${formatPrice(feed.high_24h)}</span>
              <span aria-hidden="true">·</span>
              <span>L: ${formatPrice(feed.low_24h)}</span>
            </div>
          )}

          <div className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] overflow-x-auto max-w-full">
            {INTERVALS.map((iv) => (
              <button
                key={iv}
                type="button"
                onClick={() => setIntervalVal(iv)}
                className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  interval === iv
                    ? 'bg-emerald-600/15 text-emerald-700 dark:bg-slate-800 dark:text-emerald-400 font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {iv}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadMarket(false)}
            title="Refresh market candles"
            className="p-1.5 sm:p-2 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Compact OHLCV Readout Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-5 py-1.5 bg-[var(--bg-card-alt)] border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] font-mono tabular-nums">
        {activeCandle ? (
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-4">
            <span>O: <strong className="text-[var(--text-primary)]">{formatPrice(activeCandle.open)}</strong></span>
            <span>H: <strong className="text-emerald-600 dark:text-emerald-400">{formatPrice(activeCandle.high)}</strong></span>
            <span>L: <strong className="text-red-600 dark:text-red-400">{formatPrice(activeCandle.low)}</strong></span>
            <span>C: <strong className="text-[var(--text-primary)]">{formatPrice(activeCandle.close)}</strong></span>
          </div>
        ) : (
          <span>Loading OHLCV…</span>
        )}
        <span className="text-[var(--text-muted)] hidden sm:inline">Feed: {feed?.source || 'Connecting…'}</span>
      </div>

      {/* Compact Phone-Friendly Candlestick Canvas Viewport */}
      <div ref={containerRef} className="relative w-full h-[190px] sm:h-[240px] bg-[var(--bg-card)]">
        {error && !feed ? (
          <div className="flex h-full items-center justify-center text-xs sm:text-sm text-red-500 dark:text-red-400 px-4">{error}</div>
        ) : loading && !feed ? (
          <div className="flex h-full items-center justify-center text-xs sm:text-sm text-[var(--text-secondary)]">Loading market candles…</div>
        ) : (
          <canvas
            ref={canvasRef}
            onMouseMove={(e) => handlePointerInspect(e.clientX, e.clientY)}
            onTouchMove={(e) => {
              if (e.touches[0]) handlePointerInspect(e.touches[0].clientX, e.touches[0].clientY);
            }}
            onMouseLeave={() => {
              setMousePos(null);
              setHoverCandle(null);
            }}
            className="block w-full h-full cursor-crosshair"
          />
        )}
      </div>
    </section>
  );
}
