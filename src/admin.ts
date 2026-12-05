import { bot } from "./bot";
import { db } from "./prisma/db";
import { env } from "./env";
import { approveProject, rejectProject } from "./services/projects";
import { esc, cmd } from "./lib/html";
import { EXCHANGES } from "./detector/exchanges";
import { refreshPrices } from "./detector/prices";

const admins = env.ADMIN_TG_IDS.split(",").map((s) => s.trim()).filter(Boolean);
const isAdmin = (id?: number) => id !== undefined && admins.includes(String(id));
const PAGE_SIZE = 10;
const CATEGORIES = ["airdrop", "listing", "game", "defi"];

bot.command("pending", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const rows = (await db.orm.public.Project.where({ isApproved: false }).all()).slice(0, 10);
  if (rows.length === 0) return ctx.reply("No pending projects.");

  const list = rows
    .map(
      (p) =>
        `<b>${esc(p.name)}</b> (${esc(p.category)})\n${esc(p.telegramUrl)}\n` +
        `${cmd(`/approve ${p.id}`)}\n${cmd(`/reject ${p.id}`)}`
    )
    .join("\n\n");
  await ctx.reply(list, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
});

bot.command("approve", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const id = ctx.match?.trim();
  if (!id) return ctx.reply("Usage: /approve <project id>");

  const result = await approveProject(id);
  if (!result.ok) return ctx.reply(`Not approved: ${result.reason}`);

  // fill in the price straight away for exchange-listed coins
  refreshPrices().catch(console.error);

  await ctx.reply(
    result.posted
      ? "✅ Approved and posted to the channel."
      : "⚠️ Approved, but the channel post failed. Check the server logs."
  );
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
      .map(
        (r) =>
          `<b>${esc(r.baseCoin)}</b> (${esc(r.symbol)} on ${esc(r.exchange)})\n` +
          `${cmd(`/listcoin ${r.id}`)}\n${cmd(`/dismiss ${r.id}`)}`
      )
      .join("\n\n"),
    { parse_mode: "HTML" }
  );
});

// pairs saved per exchange
bot.command("pairs", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const all = await db.orm.public.ExchangePair.all();
  const counts = new Map<string, number>();
  for (const p of all) counts.set(p.exchange, (counts.get(p.exchange) ?? 0) + 1);

  if (counts.size === 0) return ctx.reply("No pairs saved yet.");
  await ctx.reply([...counts].map(([ex, n]) => `${ex}: ${n} pairs`).join("\n"));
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

  const exchange = EXCHANGES[pair.exchange];
  const exchangeName = exchange?.name ?? pair.exchange;
  const tradeUrl = exchange
    ? exchange.tradeUrl({ symbol: pair.symbol, baseCoin: pair.baseCoin, quoteCoin: pair.quoteCoin })
    : "https://t.me/";

  const project = await db.orm.public.Project.create({
    name: pair.baseCoin,
    tagline: `Spot pair ${pair.symbol} on ${exchangeName}`,
    category: "listing",
    exchangeName,
    marketExchange: pair.exchange,
    marketSymbol: pair.symbol,
    marketQuote: pair.quoteCoin,
    telegramUrl: tradeUrl, // for exchange-listed coins this is the trade page
    isApproved: false,
  });
  await db.orm.public.ExchangePair.where({ id }).update({ reviewed: true });

  await ctx.reply(
    `Draft created: <b>${esc(project.name)}</b> (${esc(exchangeName)})\n\n` +
      `Set its category if it isn't a plain listing:\n` +
      `${cmd(`/setcat ${project.id} game`)}\n${cmd(`/setcat ${project.id} defi`)}\n\n` +
      `Then:\n${cmd(`/approve ${project.id}`)}\n${cmd(`/reject ${project.id}`)}`,
    { parse_mode: "HTML", link_preview_options: { is_disabled: true } }
  );
});

bot.command("setcat", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const [id, category] = (ctx.match ?? "").trim().split(/\s+/);
  if (!id || !CATEGORIES.includes(category ?? "")) {
    return ctx.reply("Usage: /setcat <id> <airdrop|listing|game|defi>");
  }

  const p = await db.orm.public.Project.where({ id }).first();
  if (!p) return ctx.reply("Not found.");

  await db.orm.public.Project.where({ id }).update({ category });
  await ctx.reply(`Category set to ${category}.`);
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
    rows
      .map(
        (p) =>
          `<b>${esc(p.name)}</b> (${p.reportCount} reports)\n` +
          `${cmd(`/verify ${p.id}`)}\n${cmd(`/flag ${p.id} Could not verify team or links`)}`
      )
      .join("\n\n"),
    { parse_mode: "HTML" }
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

bot.command("listpairs", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const arg = (ctx.match ?? "").trim();
  const isPage = /^\d+$/.test(arg);
  const page = isPage ? Math.max(1, Number(arg)) : 1;
  const term = isPage ? "" : arg.toLowerCase();

  const pairs = await db.orm.public.ExchangePair.all();
  const projects = await db.orm.public.Project.all();
  const listed = new Set(projects.map((p) => p.name.toLowerCase()));

  // one entry per coin, preferring its USDT pair, remembering every exchange it trades on
  const byCoin = new Map<string, { pair: (typeof pairs)[number]; exchanges: Set<string> }>();
  for (const p of pairs) {
    if (listed.has(p.baseCoin.toLowerCase())) continue;
    if (term && !p.baseCoin.toLowerCase().includes(term)) continue;

    const entry = byCoin.get(p.baseCoin);
    if (!entry) {
      byCoin.set(p.baseCoin, { pair: p, exchanges: new Set([p.exchange]) });
    } else {
      entry.exchanges.add(p.exchange);
      if (p.quoteCoin === "USDT" && entry.pair.quoteCoin !== "USDT") entry.pair = p;
    }
  }

  const coins = [...byCoin.values()].sort((a, b) => a.pair.baseCoin.localeCompare(b.pair.baseCoin));
  if (coins.length === 0) return ctx.reply("Nothing found.");

  const pages = Math.ceil(coins.length / PAGE_SIZE);
  const slice = coins.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  if (slice.length === 0) return ctx.reply(`Only ${pages} pages.`);

  const lines = slice.map(
    (c) =>
      `<b>${esc(c.pair.baseCoin)}</b> (${esc([...c.exchanges].join(", "))})\n` +
      `${cmd(`/listcoin ${c.pair.id}`)}`
  );
  const footer = term
    ? coins.length > PAGE_SIZE
      ? "\n\nMore matches exist. Use a longer search word."
      : ""
    : page < pages
      ? `\n\nNext: ${cmd(`/listpairs ${page + 1}`)}`
      : "";

  await ctx.reply(`${coins.length} coins, page ${page}/${pages}\n\n${lines.join("\n\n")}${footer}`, {
    parse_mode: "HTML",
  });
});
