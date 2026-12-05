import { bot } from "./bot";
import { db } from "./prisma/db";
import { env } from "./env";
import { approveProject, rejectProject } from "./services/projects";

const admins = env.ADMIN_TG_IDS.split(",").map((s) => s.trim()).filter(Boolean);
const isAdmin = (id?: number) => id !== undefined && admins.includes(String(id));

bot.command("pending", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const rows = (await db.orm.public.Project.where({ isApproved: false }).all()).slice(0, 10);
  if (rows.length === 0) return ctx.reply("No pending projects.");

  const list = rows
    .map((p) => `${p.name} (${p.category})\n${p.telegramUrl}\n/approve ${p.id}`)
    .join("\n\n");
  await ctx.reply(list, { link_preview_options: { is_disabled: true } });
});

bot.command("approve", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const id = ctx.match?.trim();
  if (!id) return ctx.reply("Usage: /approve <project id>");

  const result = await approveProject(id);
  if (!result.ok) return ctx.reply(`Not approved: ${result.reason}`);
  await ctx.reply(result.posted ? "✅ Approved and posted to the channel." : "⚠️ Approved, but the channel post failed. Check the server logs.");
});

bot.command("reject", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const id = ctx.match?.trim();
  if (!id) return ctx.reply("Usage: /reject <project id>");

  const result = await rejectProject(id);
  await ctx.reply(result.ok ? "🗑️ Rejected and deleted." : `Not rejected: ${result.reason}`);
});

bot.command("newpairs", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const rows = (
    await db.orm.public.ExchangePair.where({ isNewCoin: true }).where({ reviewed: false }).all()
  ).slice(0, 10);

  if (rows.length === 0) return ctx.reply("No new coins waiting.");
  await ctx.reply(rows.map((r) => `${r.baseCoin} — ${r.symbol} on ${r.exchange}`).join("\n"));
});