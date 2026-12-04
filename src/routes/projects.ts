import { Router } from "express";
import { z } from "zod";
import { db } from "../prisma/db";
import { telegramAuth } from "../middleware/telegramAuth";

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

  const project = await db.orm.public.Project.create({
    ...parsed.data,
    submitterTgId: String(res.locals.tgUser.id),
  });

  res.status(201).json({ id: project.id });
});