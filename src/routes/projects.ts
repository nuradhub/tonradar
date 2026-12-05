import { Router } from "express";
import { z } from "zod";
import { db } from "../prisma/db";
import { telegramAuth } from "../middleware/telegramAuth";
import { bot } from "../bot";
import { env } from "../env";
import { reportProject } from "../services/reports";
import { esc, cmd } from "../lib/html";

export const projectsRouter = Router();

projectsRouter.get("/", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const flagged = req.query.flagged === "true";

  const all = await db.orm.public.Project
    .where({ isApproved: true })
    .where({ isFlagged: flagged })
    .all();

  const projects = all.filter(
    (p) =>
      !category ||
      p.category === category ||
      (category === "listing" && Boolean(p.marketExchange))
  );

  projects.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) ||
    b.createdAt.getTime() - a.createdAt.getTime());

  res.json(projects);
});

const submitSchema = z.object({
  name: z.string().trim().min(2).max(120),
  tagline: z.string().trim().min(5).max(160),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(["airdrop", "listing", "game", "defi"]),
  telegramUrl: z.string().url().regex(/^https:\/\/t\.me\//, "Must be a t.me link"),
  websiteUrl: z.string().url().optional(),
  listingDate: z.string().datetime().optional(),
});

projectsRouter.post("/", telegramAuth, async (req, res) => {
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten().fieldErrors });
  }

  const tgId = String(res.locals.tgUser.id);

  // Anti-spam: max 3 projects waiting for review per user
  const pending = await db.orm.public.Project
    .where({ submitterTgId: tgId })
    .where({ isApproved: false })
    .all();
  if (pending.length >= 3) {
    return res.status(429).json({ error: "You already have 3 projects awaiting review." });
  }

  // The date only makes sense for upcoming listings, and must be a believable one.
  const { listingDate: listingDateRaw, ...data } = parsed.data;
  let listingDate: Date | undefined;
  if (listingDateRaw && data.category === "listing") {
    const t = new Date(listingDateRaw).getTime();
    const day = 86_400_000;
    if (t < Date.now() - 2 * day || t > Date.now() + 366 * day) {
      return res.status(400).json({ error: "Listing date must be within the next year." });
    }
    listingDate = new Date(t);
  }

  const project = await db.orm.public.Project.create({
    ...data,
    ...(listingDate ? { listingDate } : {}),
    submitterTgId: tgId,
  });

  // Alert the admins for pending job
  const admins = env.ADMIN_TG_IDS.split(",").map((s) => s.trim()).filter(Boolean);
  const text =
    `🆕 New submission: <b>${esc(project.name)}</b> (${esc(project.category)})\n${esc(project.telegramUrl)}\n\n` +
    `${cmd(`/approve ${project.id}`)}\n${cmd(`/reject ${project.id}`)}`;

  for (const adminId of admins) {
    bot.api
      .sendMessage(adminId, text, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      })
      .catch(console.error);
  }

  res.status(201).json({ id: project.id });
});

const reportSchema = z.object({
  reason: z.enum(["scam", "fake", "phishing", "other"]),
});

projectsRouter.post("/:id/report", telegramAuth, async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const body = reportSchema.safeParse(req.body);
  if (!id.success || !body.success) return res.status(400).json({ error: "Invalid report." });

  const result = await reportProject(id.data, String(res.locals.tgUser.id), body.data.reason);
  if (!result.ok) {
    const status = result.reason === "already_reported" ? 409 : 404;
    const error = result.reason === "already_reported" ? "You already reported this project." : "Project not found.";
    return res.status(status).json({ error });
  }
  res.status(201).json({ ok: true });
});
