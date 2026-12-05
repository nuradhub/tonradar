import { db } from "../prisma/db";
import { EXCHANGES } from "./exchanges";

const plain = (n: number) =>
  n.toLocaleString("en-US", { maximumSignificantDigits: 6, useGrouping: false });

export async function refreshPrices() {
  const projects = (await db.orm.public.Project.where({ isApproved: true }).all()).filter(
    (p) => p.marketExchange && p.marketSymbol
  );
  if (projects.length === 0) return;

  // group by exchange so each exchange is called only once
  const byExchange = new Map<string, typeof projects>();
  for (const p of projects) {
    const list = byExchange.get(p.marketExchange as string) ?? [];
    list.push(p);
    byExchange.set(p.marketExchange as string, list);
  }

  for (const [exchangeId, list] of byExchange) {
    const exchange = EXCHANGES[exchangeId];
    if (!exchange) continue;

    try {
      const tickers = await exchange.fetchTickers();
      for (const p of list) {
        const t = tickers.get(p.marketSymbol as string);
        if (!t) continue; // pair may have been delisted; keep the last known values

        await db.orm.public.Project.where({ id: p.id }).update({
          lastPrice: plain(t.lastPrice),
          change24h: t.changePct.toFixed(2),
          volume24h: String(Math.round(t.quoteVolume)),
          priceUpdatedAt: new Date(),
        });
      }
    } catch (err) {
      console.error(`[prices] ${exchangeId} failed:`, err);
    }
  }
}
