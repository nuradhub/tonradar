import { Router } from "express";
import { z } from "zod";
import { db } from "../prisma/db";
import { telegramAuth } from "../middleware/telegramAuth";
import { bot } from "../bot";
import { env } from "../env";

export const projectsRouter = Router();

projectsRouter.get("/", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;

  let query = db.orm.public.Project.where({ isApproved: true });
  if (category) query = query.where({ category });

  const projects = await query.all();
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

  const project = await db.orm.public.Project.create({
    ...parsed.data,
    submitterTgId: tgId,
  });

  // Alert the admins for pending job
  const admins = env.ADMIN_TG_IDS.split(",").map((s) => s.trim()).filter(Boolean);
  for (const adminId of admins) {
    bot.api
      .sendMessage(
        adminId,
        `🆕 New submission: ${project.name} (${project.category})\n${project.telegramUrl}\n\n/approve ${project.id}\n/reject ${project.id}`,
        { link_preview_options: { is_disabled: true } }
      )
      .catch(console.error);
  }

  res.status(201).json({ id: project.id });
});