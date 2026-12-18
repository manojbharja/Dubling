import { db } from './db.ts';

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketFeedResult {
  symbol: string;
  interval: string;
  source: string;
  is_simulated: boolean;
  price: number;
  change_pct: number;
  high_24h: number;
  low_24h: number;
  candles: Candle[];
}

const ALLOWED_SYMBOLS = new Set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
const ALLOWED_INTERVALS = new Set(['1m', '5m', '15m', '1h', '4h', '1d']);

const INTERVAL_MS: Record<string, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
};

function seededRandom(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function generateSimulatedCandles(symbol: string, interval: string): Candle[] {
  const base = symbol === 'ETHUSDT' ? 3240 : symbol === 'SOLUSDT' ? 178 : 92450;
  const stepMs = INTERVAL_MS[interval] || 900_000;
  const nowBucket = Math.floor(Date.now() / stepMs) * stepMs;
  const candles: Candle[] = [];
  let price = base;

  const symOffset = symbol === 'BTCUSDT' ? 11 : symbol === 'ETHUSDT' ? 29 : 47;
  for (let i = 79; i >= 0; i--) {
    const t = nowBucket - i * stepMs;
    const bucketIndex = Math.floor(t / stepMs) + symOffset;
    const r1 = seededRandom(bucketIndex * 1.17);
    const r2 = seededRandom(bucketIndex * 2.31);
    const drift = (r1 - 0.488) * 0.0095;
    const open = price;
    const close = Math.max(base * 0.5, open * (1 + drift));
    const range = Math.abs(close - open) + open * (0.0012 + r2 * 0.0028);
    const high = Math.max(open, close) + range * (0.35 + r2 * 0.45);
    const low = Math.max(base * 0.4, Math.min(open, close) - range * (0.35 + (1 - r2) * 0.45));
    const volume = Number((85 + r2 * 460).toFixed(2));
    candles.push({
      time: t,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
    });
    price = close;
  }

  // Add subtle live sub-bucket movement on the latest candle so Demo Mode ticks smoothly
  const last = candles[candles.length - 1];
  const secTick = Math.sin(Date.now() / 4000) * 0.0008;
  last.close = Number((last.close * (1 + secTick)).toFixed(2));
  last.high = Number(Math.max(last.high, last.close).toFixed(2));
  last.low = Number(Math.min(last.low, last.close).toFixed(2));

  return candles;
}

export async function getMarketData(rawSymbol?: string, rawInterval?: string): Promise<MarketFeedResult> {
  const symbol = ALLOWED_SYMBOLS.has((rawSymbol || '').toUpperCase())
    ? (rawSymbol as string).toUpperCase()
    : 'BTCUSDT';
  const interval = ALLOWED_INTERVALS.has(rawInterval || '') ? (rawInterval as string) : '15m';

  const row = db
    .prepare("SELECT setting_value FROM website_settings WHERE setting_key = 'chart_data_source'")
    .get() as { setting_value: string } | undefined;
  const sourceSetting = row?.setting_value || 'binance_public';

  let candles: Candle[] = [];
  let isSimulated = false;
  let activeSource = 'Demo Mode (Simulated Feed)';

  if (sourceSetting === 'binance_public') {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=80`;
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'AurelianMarkets/1.0' },
      });
      clearTimeout(timeout);
      if (resp.ok) {
        const data = (await resp.json()) as Array<Array<string | number>>;
        if (Array.isArray(data) && data.length > 0) {
          candles = data.map((k) => ({
            time: Number(k[0]),
            open: Number(k[1]),
            high: Number(k[2]),
            low: Number(k[3]),
            close: Number(k[4]),
            volume: Number(k[5]),
          }));
          activeSource = 'Binance Public Market Data API';
        }
      }
    } catch {
      // Fall through cleanly to CoinGecko or transparent Demo Mode
    }
  }

  if (candles.length === 0 && sourceSetting === 'coingecko_public') {
    try {
      const coinId = symbol === 'ETHUSDT' ? 'ethereum' : symbol === 'SOLUSDT' ? 'solana' : 'bitcoin';
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(
        `https://api.coingecko.com/api/v3/coins/${coinId}/ohlc?vs_currency=usd&days=1`,
        { signal: controller.signal },
      );
      clearTimeout(timeout);
      if (resp.ok) {
        const data = (await resp.json()) as Array<[number, number, number, number, number]>;
        if (Array.isArray(data) && data.length > 0) {
          candles = data.map((k) => ({
            time: Number(k[0]),
            open: Number(k[1]),
            high: Number(k[2]),
            low: Number(k[3]),
            close: Number(k[4]),
            volume: 0,
          }));
          activeSource = 'CoinGecko Public Market API';
        }
      }
    } catch {
      // Fall through cleanly to Demo Mode
    }
  }

  if (candles.length === 0) {
    isSimulated = true;
    activeSource =
      sourceSetting === 'demo_simulated'
        ? 'Demo Mode (Configured by Admin)'
        : 'Demo Mode (Upstream API Unavailable)';
    candles = generateSimulatedCandles(symbol, interval);
  }

  const first = candles[0];
  const last = candles[candles.length - 1];
  const changePct = first.open > 0 ? Number((((last.close - first.open) / first.open) * 100).toFixed(2)) : 0;
  const high24 = Math.max(...candles.map((c) => c.high));
  const low24 = Math.min(...candles.map((c) => c.low));

  return {
    symbol,
    interval,
    source: activeSource,
    is_simulated: isSimulated,
    price: last.close,
    change_pct: changePct,
    high_24h: high24,
    low_24h: low24,
    candles,
  };
}
