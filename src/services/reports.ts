import { db } from "../prisma/db";
import { bot } from "../bot";
import { env } from "../env";
import { esc, cmd } from "../lib/html";

const REPORT_ALERT_AT = 3;

export async function reportProject(projectId: string, reporterTgId: string, reason: string) {
  const project = await db.orm.public.Project.where({ id: projectId }).first();
  if (!project || !project.isApproved) return { ok: false, reason: "not_found" } as const;

  const existing = await db.orm.public.Report.where({ projectId }).where({ reporterTgId }).first();
  if (existing) return { ok: false, reason: "already_reported" } as const;

  await db.orm.public.Report.create({ projectId, reporterTgId, reason });

  const total = (await db.orm.public.Report.where({ projectId }).all()).length;
  await db.orm.public.Project.where({ id: projectId }).update({ reportCount: total });

  if (total === REPORT_ALERT_AT) {
    const admins = env.ADMIN_TG_IDS.split(",").map((s) => s.trim()).filter(Boolean);
    const text =
      `⚠️ <b>${esc(project.name)}</b> now has ${total} reports.\n${esc(project.telegramUrl)}\n\n` +
      `${cmd(`/flag ${project.id} Could not verify team or links`)}\n` +
      `${cmd(`/verify ${project.id}`)}`;

    for (const id of admins) {
      bot.api
        .sendMessage(id, text, {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        })
        .catch(console.error);
    }
  }

  return { ok: true } as const;
}