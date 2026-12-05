import { env } from "../env";

export type PairInfo = {
  exchange: string;
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
};

type BybitItem = { symbol: string; baseCoin: string; quoteCoin: string; status: string };

export async function fetchBybitSpot(): Promise<PairInfo[]> {
  const res = await fetch(`${env.BYBIT_BASE_URL}/v5/market/instruments-info?category=spot`);
  if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);

  const data = await res.json();
  if (data.retCode !== 0) throw new Error(`Bybit error: ${data.retMsg}`);

  return (data.result.list as BybitItem[])
    .filter((i) => i.status === "Trading")
    .map((i) => ({
      exchange: "bybit",
      symbol: i.symbol,
      baseCoin: i.baseCoin,
      quoteCoin: i.quoteCoin,
    }));
}