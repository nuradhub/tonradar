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
  await ctx.reply(
    rows
      .map((r) => `${r.baseCoin} (${r.symbol} on ${r.exchange})\n/listcoin ${r.id}\n/dismiss ${r.id}`)
      .join("\n\n")
  );
});

bot.command("pairs", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const n = (await db.orm.public.ExchangePair.where({ exchange: "bybit" }).all()).length;
  await ctx.reply(`Bybit pairs saved: ${n}`);
});

bot.command("dismiss", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const id = (ctx.match ?? "").trim();
  if (!id) return ctx.reply("Usage: /dismiss <id>");
  await db.orm.public.ExchangePair.where({ id }).update({ reviewed: true });
  await ctx.reply("Dismissed.");
});

bot.command("listcoin", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const id = (ctx.match ?? "").trim();
  if (!id) return ctx.reply("Usage: /listcoin <id>");

  const pair = await db.orm.public.ExchangePair.where({ id }).first();
  if (!pair) return ctx.reply("Not found.");

  const exchangeName = pair.exchange.charAt(0).toUpperCase() + pair.exchange.slice(1);
  const project = await db.orm.public.Project.create({
    name: pair.baseCoin,
    tagline: `Now trading on ${exchangeName} as ${pair.symbol}`,
    category: "listing",
    exchangeName,
    telegramUrl: `https://www.bybit.com/en/trade/spot/${pair.baseCoin}/${pair.quoteCoin}`,
    isApproved: false,
  });
  await db.orm.public.ExchangePair.where({ id }).update({ reviewed: true });

  await ctx.reply(
    `Draft created: ${project.name}\nCheck it, then:\n/approve ${project.id}\n/reject ${project.id}`
  );
});

bot.command("find", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const term = (ctx.match ?? "").trim().toLowerCase();
  if (!term) return ctx.reply("Usage: /find <part of a name>");

  const rows = (await db.orm.public.Project.where({ isApproved: true }).all())
    .filter((p) => p.name.toLowerCase().includes(term))
    .slice(0, 10);
  if (rows.length === 0) return ctx.reply("No match.");

  await ctx.reply(
    rows.map((p) => `${p.name} (${p.reportCount} reports)\n${p.id}`).join("\n\n")
  );
});

bot.command("flag", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const [id, ...note] = (ctx.match ?? "").trim().split(" ");
  if (!id) return ctx.reply("Usage: /flag <id> <note shown to users>");

  const p = await db.orm.public.Project.where({ id }).first();
  if (!p) return ctx.reply("Not found.");

  await db.orm.public.Project.where({ id }).update({
    isFlagged: true,
    isVerified: false,
    flagNote: note.join(" ").slice(0, 300) || "Flagged after review.",
  });
  await ctx.reply("🚩 Flagged. It now appears in the Flagged tab.");
});

bot.command("unflag", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const id = (ctx.match ?? "").trim();
  if (!id) return ctx.reply("Usage: /unflag <id>");
  await db.orm.public.Project.where({ id }).update({ isFlagged: false, flagNote: null });
  await ctx.reply("Unflagged.");
});

bot.command("verify", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const id = (ctx.match ?? "").trim();
  if (!id) return ctx.reply("Usage: /verify <id>");
  await db.orm.public.Project.where({ id }).update({ isVerified: true, isFlagged: false });
  await ctx.reply("✅ Verified.");
});

bot.command("unverify", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const id = (ctx.match ?? "").trim();
  if (!id) return ctx.reply("Usage: /unverify <id>");
  await db.orm.public.Project.where({ id }).update({ isVerified: false });
  await ctx.reply("Verification removed.");
});
