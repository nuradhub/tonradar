import { env } from "../env";

export type PairInfo = {
  exchange: string;
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
};

// Market snapshot for one pair
export type Ticker = {
  lastPrice: number;
  changePct: number; 
  quoteVolume: number;
};

export type Exchange = {
  id: string;
  name: string;
  tradeUrl(p: { symbol: string; baseCoin: string; quoteCoin: string }): string;
  fetchPairs(): Promise<PairInfo[]>;
  fetchTickers(): Promise<Map<string, Ticker>>;
};

async function getJson(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

const num = (v: unknown): number | null => {
  const n = Number(v);
  return v !== "" && v !== null && v !== undefined && Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------- Bybit
const bybit: Exchange = {
  id: "bybit",
  name: "Bybit",
  tradeUrl: (p) => `https://www.bybit.com/en/trade/spot/${p.baseCoin}/${p.quoteCoin}`,

  async fetchPairs() {
    const data = await getJson(`${env.BYBIT_BASE_URL}/v5/market/instruments-info?category=spot`);
    if (data.retCode !== 0) throw new Error(`Bybit error: ${data.retMsg}`);

    return (data.result.list as any[])
      .filter((i) => i.status === "Trading")
      .map((i) => ({
        exchange: "bybit",
        symbol: i.symbol,
        baseCoin: i.baseCoin,
        quoteCoin: i.quoteCoin,
      }));
  },

  async fetchTickers() {
    const data = await getJson(`${env.BYBIT_BASE_URL}/v5/market/tickers?category=spot`);
    if (data.retCode !== 0) throw new Error(`Bybit error: ${data.retMsg}`);

    const out = new Map<string, Ticker>();
    for (const t of data.result.list as any[]) {
      const last = num(t.lastPrice);
      const pct = num(t.price24hPcnt); // a fraction, 0.12 = 12%
      if (last === null || pct === null) continue;
      out.set(t.symbol, { lastPrice: last, changePct: pct * 100, quoteVolume: num(t.turnover24h) ?? 0 });
    }
    return out;
  },
};

// -------------------------------------------------------------- Binance
// Default base URL is Binance's market-data-only host, which needs no API key.
const binance: Exchange = {
  id: "binance",
  name: "Binance",
  tradeUrl: (p) => `https://www.binance.com/en/trade/${p.baseCoin}_${p.quoteCoin}?type=spot`,

  async fetchPairs() {
    const data = await getJson(`${env.BINANCE_BASE_URL}/api/v3/exchangeInfo`);
    return (data.symbols as any[])
      .filter((s) => s.status === "TRADING")
      .map((s) => ({
        exchange: "binance",
        symbol: s.symbol,
        baseCoin: s.baseAsset,
        quoteCoin: s.quoteAsset,
      }));
  },

  async fetchTickers() {
    const data = await getJson(`${env.BINANCE_BASE_URL}/api/v3/ticker/24hr`);
    const out = new Map<string, Ticker>();
    for (const t of data as any[]) {
      const last = num(t.lastPrice);
      const pct = num(t.priceChangePercent); // already a percent
      if (last === null || pct === null) continue;
      out.set(t.symbol, { lastPrice: last, changePct: pct, quoteVolume: num(t.quoteVolume) ?? 0 });
    }
    return out;
  },
};

// ------------------------------------------------------------------ OKX
const okx: Exchange = {
  id: "okx",
  name: "OKX",
  tradeUrl: (p) =>
    `https://www.okx.com/trade-spot/${p.baseCoin.toLowerCase()}-${p.quoteCoin.toLowerCase()}`,

  async fetchPairs() {
    const data = await getJson(`${env.OKX_BASE_URL}/api/v5/public/instruments?instType=SPOT`);
    if (data.code !== "0") throw new Error(`OKX error: ${data.msg}`);

    return (data.data as any[])
      .filter((i) => i.state === "live")
      .map((i) => ({
        exchange: "okx",
        symbol: i.instId, // e.g. BTC-USDT
        baseCoin: i.baseCcy,
        quoteCoin: i.quoteCcy,
      }));
  },

  async fetchTickers() {
    const data = await getJson(`${env.OKX_BASE_URL}/api/v5/market/tickers?instType=SPOT`);
    if (data.code !== "0") throw new Error(`OKX error: ${data.msg}`);

    const out = new Map<string, Ticker>();
    for (const t of data.data as any[]) {
      const last = num(t.last);
      const open = num(t.open24h);
      if (last === null || open === null || open <= 0) continue;
      out.set(t.instId, {
        lastPrice: last,
        changePct: ((last - open) / open) * 100,
        quoteVolume: num(t.volCcy24h) ?? 0,
      });
    }
    return out;
  },
};

// ------------------------------------------------------------- registry
// To add another exchange later: write one more object like the ones above and add it here.
export const EXCHANGES: Record<string, Exchange> = { bybit, binance, okx };

export function enabledExchanges(): Exchange[] {
  return env.EXCHANGES.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((id) => EXCHANGES[id])
    .map((id) => EXCHANGES[id]);
}

// ------------------------------------------------- cached single-pair lookup
// Used by the admin commands so a busy chat does not hammer the exchange APIs.
const tickerCache = new Map<string, { at: number; data: Map<string, Ticker> }>();

export async function getTicker(exchangeId: string, symbol: string): Promise<Ticker | null> {
  const exchange = EXCHANGES[exchangeId];
  if (!exchange) return null;

  let hit = tickerCache.get(exchangeId);
  if (!hit || Date.now() - hit.at > 120_000) {
    try {
      hit = { at: Date.now(), data: await exchange.fetchTickers() };
      tickerCache.set(exchangeId, hit);
    } catch (err) {
      console.error(`[tickers] ${exchangeId} failed:`, err);
      return null;
    }
  }
  return hit.data.get(symbol) ?? null;
}
