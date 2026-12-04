import { bot } from "../bot";
import { env } from "../env";

await bot.api.sendMessage(env.CHANNEL_ID, "✅ TONRadar test post");
console.log("sent");