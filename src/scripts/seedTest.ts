import { db } from "../prisma/db";

const day = 86_400_000;
const rows = [
  { name: "Notcoin Quest", tagline: "Daily tasks with a token claim at the end", category: "airdrop", isFeatured: true },
  { name: "TonFlow", tagline: "Swap and farm on TON with low fees", category: "defi" },
  { name: "Gem Hunters", tagline: "Find gems, earn TON in this mini game", category: "game" },
  { name: "Orbit Token", tagline: "Spot listing planned on a major exchange", category: "listing", listingDate: new Date(Date.now() + 3 * day) },
];

for (const r of rows) {
  await db.orm.public.Project.create({
    ...r,
    telegramUrl: "https://t.me/example",
    isApproved: true,
  });
}
console.log("seeded");