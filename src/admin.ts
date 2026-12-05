import type { Context } from "grammy";
import { bot } from "./bot";
import { db } from "./prisma/db";
import { env } from "./env";
import { approveProject, rejectProject } from "./services/projects";
import { esc, cmd } from "./lib/html";
import { marketText } from "./lib/format";
import { EXCHANGES, getTicker } from "./detector/exchanges";
import { refreshPrices } from "./detector/prices";
import {
  findCoins,
  getCoin,
  shorten,
  makeTagline,
  suggestCategory,
  type CgDetails,
  type CgMatch,
} from "./services/coingecko";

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
          `${cmd(`/coin ${r.id}`)}\n${cmd(`/dismiss ${r.id}`)}`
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

// ------------------------------------------------------------------ inspect
// Shows what a coin is BEFORE you draft it: exchange data plus up to 3 CoinGecko matches.
async function inspectPair(ctx: Context, pairId: string) {
  const pair = await db.orm.public.ExchangePair.where({ id: pairId }).first();
  if (!pair) return ctx.reply("Not found.");

  const sameCoin = await db.orm.public.ExchangePair.where({ baseCoin: pair.baseCoin }).all();
  const onExchanges = [...new Set(sameCoin.map((p) => p.exchange))];

  const lines: string[] = [`<b>${esc(pair.baseCoin)}</b> on ${esc(onExchanges.join(", "))}`];
  if (pair.isNewCoin) lines.push(`🆕 Detected as new on ${esc(pair.exchange)}`);

  const ticker = await getTicker(pair.exchange, pair.symbol);
  if (ticker) lines.push(esc(marketText(ticker, pair.quoteCoin)));

  let matches: CgMatch[] = [];
  try {
    matches = await findCoins(pair.baseCoin);
  } catch (err) {
    lines.push(`⚠️ CoinGecko lookup failed: ${esc((err as Error).message)}`);
  }

  if (matches.length === 0) {
    lines.push(
      "",
      "No CoinGecko match. It may be very new or unlisted, so check it yourself before listing."
    );
  }

  for (const [i, m] of matches.entries()) {
    let d: CgDetails;
    try {
      d = await getCoin(m.id);
    } catch (err) {
      lines.push("", `${i + 1}. ${esc(m.name)}: details failed (${esc((err as Error).message)})`);
      continue;
    }

    lines.push(
      "",
      `${i + 1}. <b>${esc(d.name)}</b> (${d.rank ? `rank #${d.rank}` : "unranked"})`,
      `Categories: ${esc(d.categories.slice(0, 4).join(", ") || "none listed")}`,
      esc(shorten(d.description, 220) || "No description."),
      ...(d.website ? [esc(d.website)] : []),
      `Suggested category: ${suggestCategory(d.categories)}`,
      cmd(`/listcoin ${pair.id} ${d.id}`)
    );
  }

  lines.push("", "Not any of these? List it as a plain listing:", cmd(`/listcoin ${pair.id} none`));

  await ctx.reply(lines.join("\n"), {
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });
}

bot.command("coin", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const id = (ctx.match ?? "").trim();
  if (!id) return ctx.reply("Usage: /coin <id>");
  await inspectPair(ctx, id);
});

// ------------------------------------------------------------------ listcoin
// /listcoin <pair id>                  -> shows the inspect view
// /listcoin <pair id> <coingecko id>   -> drafts it with description, website, logo, category
// /listcoin <pair id> none             -> drafts it as a plain listing
bot.command("listcoin", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;
  const [pairId, cgId] = (ctx.match ?? "").trim().split(/\s+/);
  if (!pairId) return ctx.reply("Usage: /listcoin <id> <coingecko id | none>");
  if (!cgId) return inspectPair(ctx, pairId);

  const pair = await db.orm.public.ExchangePair.where({ id: pairId }).first();
  if (!pair) return ctx.reply("Not found.");

  const existing = (await db.orm.public.Project.all()).find(
    (p) => p.marketExchange === pair.exchange && p.marketSymbol === pair.symbol
  );
  if (existing) return ctx.reply("This pair already has a project (pending or live).");

  let details: CgDetails | null = null;
  if (cgId !== "none") {
    try {
      details = await getCoin(cgId);
    } catch (err) {
      return ctx.reply(`CoinGecko lookup failed: ${(err as Error).message}`);
    }
  }

  const exchange = EXCHANGES[pair.exchange];
  const exchangeName = exchange?.name ?? pair.exchange;
  const tradeUrl = exchange
    ? exchange.tradeUrl({ symbol: pair.symbol, baseCoin: pair.baseCoin, quoteCoin: pair.quoteCoin })
    : "https://t.me/";

  const fallbackTagline = `Spot pair ${pair.symbol} on ${exchangeName}`;
  const category = details ? suggestCategory(details.categories) : "listing";

  const project = await db.orm.public.Project.create({
    name: (details?.name ?? pair.baseCoin).slice(0, 120),
    tagline: details ? makeTagline(details.description, fallbackTagline) : fallbackTagline,
    category,
    exchangeName,
    marketExchange: pair.exchange,
    marketSymbol: pair.symbol,
    marketQuote: pair.quoteCoin,
    telegramUrl: tradeUrl, // for exchange-listed coins this is the trade page
    isApproved: false,
    ...(details?.description ? { description: shorten(details.description, 1500) } : {}),
    ...(details?.website ? { websiteUrl: details.website } : {}),
    ...(details?.logoUrl ? { logoUrl: details.logoUrl } : {}),
  });
  await db.orm.public.ExchangePair.where({ id: pairId }).update({ reviewed: true });

  const otherCategories = CATEGORIES.filter((c) => c !== category).map(
    (c) => cmd(`/setcat ${project.id} ${c}`)
  );

  await ctx.reply(
    `Draft created: <b>${esc(project.name)}</b> (${esc(exchangeName)})\n` +
      `Category: <b>${category}</b>${details ? " (suggested from CoinGecko)" : ""}\n\n` +
      `Change the category if it's wrong:\n${otherCategories.join("\n")}\n\n` +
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

// ----------------------------------------------------------------- listpairs
// /listpairs                  all exchanges, page 1
// /listpairs 2                page 2
// /listpairs binance          only coins on Binance
// /listpairs okx ton          coins on OKX with "ton" in the name
// /listpairs binance ton 2    page 2 of that search
bot.command("listpairs", async (ctx) => {
  if (!isAdmin(ctx.from?.id)) return;

  const tokens = (ctx.match ?? "").trim().split(/\s+/).filter(Boolean);
  const exchangeFilter =
    tokens[0] && EXCHANGES[tokens[0].toLowerCase()] ? tokens.shift()!.toLowerCase() : null;

  const last = tokens[tokens.length - 1];
  const hasPage = last !== undefined && /^\d+$/.test(last);
  const page = hasPage ? Math.max(1, Number(last)) : 1;
  const term = (hasPage ? tokens.slice(0, -1) : tokens).join(" ").toLowerCase();

  const pairs = await db.orm.public.ExchangePair.all();
  const projects = await db.orm.public.Project.all();

  // coins that already have a draft or live project
  const projectKeys = new Set(
    projects.filter((p) => p.marketExchange && p.marketSymbol).map((p) => `${p.marketExchange}:${p.marketSymbol}`)
  );
  const listedBases = new Set<string>();
  for (const p of pairs) if (projectKeys.has(`${p.exchange}:${p.symbol}`)) listedBases.add(p.baseCoin);
  const listedNames = new Set(projects.map((p) => p.name.toLowerCase()));

  // every exchange each coin trades on, shown on its line
  const exchangesByCoin = new Map<string, Set<string>>();
  for (const p of pairs) {
    const set = exchangesByCoin.get(p.baseCoin) ?? new Set<string>();
    set.add(p.exchange);
    exchangesByCoin.set(p.baseCoin, set);
  }

  // one representative pair per coin, preferring its USDT pair
  const byCoin = new Map<string, (typeof pairs)[number]>();
  for (const p of pairs) {
    if (exchangeFilter && p.exchange !== exchangeFilter) continue;
    if (listedBases.has(p.baseCoin) || listedNames.has(p.baseCoin.toLowerCase())) continue;
    if (term && !p.baseCoin.toLowerCase().includes(term)) continue;

    const current = byCoin.get(p.baseCoin);
    if (!current || (p.quoteCoin === "USDT" && current.quoteCoin !== "USDT")) byCoin.set(p.baseCoin, p);
  }

  const coins = [...byCoin.values()].sort((a, b) => a.baseCoin.localeCompare(b.baseCoin));
  if (coins.length === 0) return ctx.reply("Nothing found.");

  const pages = Math.ceil(coins.length / PAGE_SIZE);
  const slice = coins.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  if (slice.length === 0) return ctx.reply(`Only ${pages} pages.`);

  // fetch each needed exchange's prices once, then read from the cache
  await Promise.all([...new Set(slice.map((p) => p.exchange))].map((id) => getTicker(id, "")));

  const lines: string[] = [];
  for (const p of slice) {
    const t = await getTicker(p.exchange, p.symbol);
    lines.push(
      `<b>${esc(p.baseCoin)}</b> (${esc([...(exchangesByCoin.get(p.baseCoin) ?? [])].join(", "))})\n` +
        (t ? `${esc(marketText(t, p.quoteCoin))}\n` : "") +
        cmd(`/coin ${p.id}`)
    );
  }

  const nextCommand = `/listpairs ${[exchangeFilter, term, String(page + 1)].filter(Boolean).join(" ")}`;
  const header =
    `${coins.length} coins${exchangeFilter ? ` on ${exchangeFilter}` : ""}, page ${page}/${pages}\n` +
    `Filter: /listpairs ${Object.keys(EXCHANGES).join(" | ")}`;
  const footer = page < pages ? `\n\nNext: ${cmd(nextCommand)}` : "";

  await ctx.reply(`${header}\n\n${lines.join("\n\n")}${footer}`, {
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  });
});
