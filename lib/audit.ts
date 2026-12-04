// Журнал аудита: важные действия сотрудников и клиентов (ТЗ, раздел 2.2).
import { prisma } from "./prisma";

export async function audit(actorId: string | null | undefined, action: string, details = ""): Promise<void> {
  try {
    await prisma.auditLog.create({ data: { actorId: actorId ?? null, action, details: details.slice(0, 500) } });
  } catch (error) {
    // Журнал не должен ломать основное действие
    console.error("audit log failed", error);
  }
}

export async function getAuditLog(limit = 100) {
  return prisma.auditLog.findMany({ orderBy: { at: "desc" }, take: limit });
}
