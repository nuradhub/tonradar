import "dotenv/config";
import { z } from "zod";

export const env = z
  .object({
    PORT: z.coerce.number().default(3000),
    BOT_TOKEN: z.string().min(10),
    ADMIN_TG_IDS: z.string().default(""),
    CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
    MINI_APP_URL: z.string().url(),
    CHANNEL_ID: z.string().startsWith("@"),
    MINI_APP_DIRECT_LINK: z.string().default(""),
    DETECTOR_ENABLED: z.enum(["true", "false"]).default("false"),
    BYBIT_BASE_URL: z.string().url().default("https://api.bybit.com"),
    EXCHANGES: z.string().default("bybit"),
    BINANCE_BASE_URL: z.string().url().default("https://data-api.binance.vision"),
    OKX_BASE_URL: z.string().url().default("https://www.okx.com"),
    COINGECKO_API_KEY: z.string().default("")
  })
  .parse(process.env);