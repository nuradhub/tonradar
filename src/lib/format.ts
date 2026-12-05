export const fmtPrice = (n: number) =>
  n.toLocaleString("en-US", { maximumSignificantDigits: 6 });

export const fmtCompact = (n: number) =>
  n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });

// "0.0021 USDT +3.10% · Vol 4.2M"
export function marketText(t: { lastPrice: number; changePct: number; quoteVolume: number }, quote: string) {
  const sign = t.changePct >= 0 ? "+" : "";
  return `${fmtPrice(t.lastPrice)} ${quote} ${sign}${t.changePct.toFixed(2)}% · Vol ${fmtCompact(t.quoteVolume)}`;
}
