import { db } from "../prisma/db";

const p = await db.orm.public.Project.create({
  name: "Demo Project",
  tagline: "A test airdrop for TONRadar",
  category: "airdrop",
  telegramUrl: "https://t.me/example",
});
console.log("created", p.id);