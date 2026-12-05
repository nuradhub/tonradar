import { env } from "../env";

const BASE = "https://api.coingecko.com/api/v3";
const TTL_MS = 10 * 60_000;

export type CgMatch = { id: string; name: string; symbol: string; rank: number | null };

export type CgDetails = {
  id: string;
  name: string;
  description: string;
  categories: string[];
  website: string | null;
  logoUrl: string | null;
  rank: number | null;
};

// Small in-memory cache so inspecting the same coin twice costs no extra API calls.
const cache = new Map<string, { at: number; value: any }>();

async function cg(path: string): Promise<any> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const headers: Record<string, string> = {};
  // A free Demo key gives higher limits. Without one the public limit is much lower.
  if (env.COINGECKO_API_KEY) headers["x-cg-demo-api-key"] = env.COINGECKO_API_KEY;

  const res = await fetch(`${BASE}${path}`, { headers, signal: AbortSignal.timeout(15_000) });
  if (res.status === 429) throw new Error("CoinGecko rate limit reached, try again in a minute");
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);

  const value = await res.json();
  cache.set(path, { at: Date.now(), value });
  return value;
}

// ---------------------------------------------------------------- text helpers
export function cleanText(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (lastStop > max * 0.4) return cut.slice(0, lastStop + 1);
  return cut.replace(/\s+\S*$/, "") + "…";
}

// First sentence of the description, used as the card's one-line tagline
export function makeTagline(description: string, fallback: string): string {
  const first = description.split(/(?<=[.!?])\s/)[0] ?? "";
  const tagline = shorten(first, 160);
  return tagline.length >= 5 ? tagline : fallback;
}

// ---------------------------------------------------------------- lookups
// Many unrelated tokens share a ticker, so return up to 3 exact-symbol matches,
// best market-cap rank first. The admin picks one; nothing is attached automatically.
export async function findCoins(symbol: string): Promise<CgMatch[]> {
  const data = await cg(`/search?query=${encodeURIComponent(symbol)}`);
  const want = symbol.toLowerCase();

  return (data.coins as any[])
    .filter((c) => String(c.symbol).toLowerCase() === want)
    .map((c) => ({
      id: String(c.id),
      name: String(c.name),
      symbol: String(c.symbol),
      rank: typeof c.market_cap_rank === "number" ? c.market_cap_rank : null,
    }))
    .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9))
    .slice(0, 3);
}

export async function getCoin(id: string): Promise<CgDetails> {
  const d = await cg(
    `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false` +
      `&community_data=false&developer_data=false&sparkline=false`
  );

  const homepages = ((d.links?.homepage as string[] | undefined) ?? []).filter(
    (u) => typeof u === "string" && u.startsWith("http")
  );

  return {
    id: String(d.id),
    name: String(d.name),
    description: cleanText(d.description?.en ?? ""),
    categories: ((d.categories as string[] | undefined) ?? []).filter(Boolean),
    website: homepages[0] ?? null,
    logoUrl: d.image?.small ?? null,
    rank: typeof d.market_cap_rank === "number" ? d.market_cap_rank : null,
  };
}

export function suggestCategory(categories: string[]): "game" | "defi" | "listing" {
  const text = categories.join(" | ").toLowerCase();
  if (/gaming|gamefi|play[- ]to[- ]earn/.test(text)) return "game";
  if (/defi|decentralized finance|decentralized exchange|\bdex\b|lending|yield|liquid staking/.test(text)) {
    return "defi";
  }
  return "listing";
}
