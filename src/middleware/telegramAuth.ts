import type { Request, Response, NextFunction } from "express";
import { verifyInitData } from "../lib/verifyInitData";
import { env } from "../env";

export const telegramAuth = (req: Request, res: Response, next: NextFunction)=> {
  const header = req.headers.authorization ?? "";
  const [scheme, initData] = header.split(" ");
  if (scheme !== "tma" || !initData) {
    return res.status(401).json({ error: "Missing Telegram auth" });
  }

  const user = verifyInitData(initData, env.BOT_TOKEN);
  if (!user) return res.status(401).json({ error: "Invalid Telegram auth" });

  res.locals.tgUser = user;
  next();
}