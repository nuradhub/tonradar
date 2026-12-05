import { db } from "../prisma/db";
import type { PairInfo } from "./exchanges";

export async function scanExchange(exchange: string, fetcher: () => Promise<PairInfo[]>) {
  const current = await fetcher();
  if (current.length === 0) throw new Error(`${exchange} returned no pairs, skipping`);

  const known = await db.orm.public.ExchangePair.where({ exchange }).all();
  const baseline = known.length === 0;
  const knownSymbols = new Set(known.map((k) => k.symbol));
  const knownBases = new Set(known.map((k) => k.baseCoin));

  const fresh = current.filter((p) => !knownSymbols.has(p.symbol));
  const newCoins: PairInfo[] = [];

  for (const p of fresh) {
    const isNewCoin = !baseline && !knownBases.has(p.baseCoin);
    await db.orm.public.ExchangePair.create({ ...p, isNewCoin, reviewed: baseline });
    knownBases.add(p.baseCoin);
    if (isNewCoin) newCoins.push(p);
  }

  return { baseline, added: fresh.length, newCoins };
}