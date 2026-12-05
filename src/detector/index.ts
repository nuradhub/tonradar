// server/src/detector/index.ts
import { bot } from "../bot";
import { env } from "../env";
import { enabledExchanges, type Exchange } from "./exchanges";
import { scanExchange } from "./scan";
import { refreshPrices } from "./prices";
import { esc, cmd } from "../lib/html";

const INTERVAL_MS = 5 * 60_000;
const admins = env.ADMIN_TG_IDS.split(",").map((s) => s.trim()).filter(Boolean);
let running = false;

// One exchange failing (blocked region, timeout) must not stop the others.
async function scanOne(ex: Exchange) {
  try {
    const r = await scanExchange(ex.id, () => ex.fetchPairs());
    if (r.baseline) console.log(`[detector] ${ex.id} baseline saved: ${r.added} pairs`);

    for (const p of r.newCoins) {
      const text =
        `🆕 New coin on ${esc(ex.name)}: <b>${esc(p.baseCoin)}</b>\n` +
        `First pair: ${esc(p.symbol)}\n\n` +
        `See all: ${cmd("/newpairs")}`;
      for (const id of admins) {
        bot.api.sendMessage(id, text, { parse_mode: "HTML" }).catch(console.error);
      }
    }
  } catch (err) {
    console.error(`[detector] ${ex.id} failed:`, err);
  }
}

async function tick() {
  if (running) return; // never let two scans overlap
  running = true;
  try {
    for (const ex of enabledExchanges()) await scanOne(ex);
    await refreshPrices();
  } finally {
    running = false;
  }
}

export function startDetector() {
  console.log(`[detector] exchanges: ${enabledExchanges().map((e) => e.id).join(", ") || "none"}`);
  tick();
  setInterval(tick, INTERVAL_MS);
}
