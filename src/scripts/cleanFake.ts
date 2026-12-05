import { db } from "../prisma/db";

await db.orm.public.ExchangePair.where({ exchange: "fake" }).delete();
console.log("fake rows removed");