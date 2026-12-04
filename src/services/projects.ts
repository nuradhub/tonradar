import { InlineKeyboard } from "grammy";
import { bot } from "../bot";
import { db } from "../prisma/db";
import { env } from "../env";

const LABELS: Record<string, string> = {
  airdrop: "🪂 Airdrop",
  listing: "📈 Upcoming Listing",
  game: "🎮 Game",
  defi: "💰 DeFi",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const postToChannel = async (p: { name: string; tagline: string; category: string; telegramUrl: string })=> {
  const text = `${LABELS[p.category] ?? "🆕 New"}\n\n<b>${esc(p.name)}</b>\n${esc(p.tagline)}`;

  await bot.api.sendMessage(env.CHANNEL_ID, text, {
    parse_mode: "HTML",
    reply_markup: new InlineKeyboard()
      .url("🚀 Open in TONRadar", env.MINI_APP_DIRECT_LINK)
      .row()
      .url("💬 Project Telegram", p.telegramUrl),
  });
}

export const approveProject = async (id: string)=> {
  const project = await db.orm.public.Project.where({ id }).first();
  if (!project) return { ok: false, reason: "not_found" } as const;
  if (project.isApproved) return { ok: false, reason: "already_approved" } as const;

  await db.orm.public.Project.where({ id }).update({ isApproved: true });

  try {
    await postToChannel(project);
    return { ok: true, posted: true } as const;
  } catch (err) {
    console.error("Channel post failed:", err);
    return { ok: true, posted: false } as const;
  }
}

export const rejectProject = async (id: string)=> {
  const project = await db.orm.public.Project.where({ id }).first();
  if (!project) return { ok: false, reason: "not_found" } as const;
  if (project.isApproved) return { ok: false, reason: "already_approved" } as const;

  await db.orm.public.Project.where({ id }).delete();
  return { ok: true } as const;
}