import { scanExchange } from "../detector/scan";

const base = [
  { exchange: "fake", symbol: "AAAUSDT", baseCoin: "AAA", quoteCoin: "USDT" },
  { exchange: "fake", symbol: "BBBUSDT", baseCoin: "BBB", quoteCoin: "USDT" },
];

// 1st run: baseline, nothing should be flagged
console.log(await scanExchange("fake", async () => base));

// 2nd run: a new pair for a known coin (not news) plus a brand new coin
const later = [
  ...base,
  { exchange: "fake", symbol: "AAABTC", baseCoin: "AAA", quoteCoin: "BTC" },
  { exchange: "fake", symbol: "NEWUSDT", baseCoin: "NEW", quoteCoin: "USDT" },
];
console.log(await scanExchange("fake", async () => later));