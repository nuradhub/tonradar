import { Bot, InlineKeyboard } from "grammy";
import { env } from "./env";

export const bot = new Bot(env.BOT_TOKEN);

bot.command("start", (ctx) =>
  ctx.reply(
    "👋 Welcome to TONRadar!\n\nDiscover verified TON mini apps, airdrops and upcoming exchange listings.",
    {
      reply_markup: new InlineKeyboard().webApp("🚀 Open TONRadar", env.MINI_APP_URL),
    }
  )
);

bot.command("id", (ctx) => ctx.reply(`Your Telegram ID: ${ctx.from?.id}`));

bot.catch((err) => console.error("Bot error:", err.error));