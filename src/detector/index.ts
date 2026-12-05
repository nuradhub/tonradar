// server/src/detector/index.ts
import { bot } from "../bot";
import { env } from "../env";
import { fetchBybitSpot } from "./bybit";
import { scanExchange } from "./scan";
import { esc, cmd } from "../lib/html";

const INTERVAL_MS = 5 * 60_000;
const admins = env.ADMIN_TG_IDS.split(",").map((s) => s.trim()).filter(Boolean);
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const r = await scanExchange("bybit", fetchBybitSpot);
    if (r.baseline) console.log(`[detector] bybit baseline saved: ${r.added} pairs`);

    for (const p of r.newCoins) {
      const text =
        `🆕 New coin on Bybit: <b>${esc(p.baseCoin)}</b>\n` +
        `First pair: ${esc(p.symbol)}\n\n` +
        `See all: ${cmd("/newpairs")}`;
      for (const id of admins) {
        bot.api.sendMessage(id, text, { parse_mode: "HTML" }).catch(console.error);
      }
    }
  } catch (err) {
    console.error("[detector] bybit failed:", err);
  } finally {
    running = false;
  }
}

export function startDetector() {
  tick();
  setInterval(tick, INTERVAL_MS);
}