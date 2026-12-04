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

export async function getAuditLog(limit = 100, actorId?: string) {
  return prisma.auditLog.findMany({
    where: actorId ? { actorId } : undefined,
    orderBy: { at: "desc" },
    take: limit,
  });
}

// Группа события для фильтра в журнале
export const AUDIT_CATEGORIES = [
  { value: "auth", label: "Вход и профиль" },
  { value: "nav", label: "Переходы по разделам" },
  { value: "cart", label: "Корзина" },
  { value: "order", label: "Заказы" },
  { value: "menu", label: "Меню и промокоды" },
  { value: "staff", label: "Сотрудники" },
] as const;

export function auditCategory(action: string): string {
  if (action.startsWith("Открыл раздел")) return "nav";
  if (/период|Статус изменён автоматически/i.test(action)) return "staff";
  if (/корзин|Добавил в корзину|Изменил количество|Убрал из корзины|промокод.*корзин|Применил промокод|Повторил/i.test(action)) return "cart";
  if (/заказ|Взял|Принял|Приготовил|Передал|Доставил|Назначил|Отменил|Оценил/i.test(action)) return "order";
  if (/блюд|промокод/i.test(action)) return "menu";
  if (/сотрудник/i.test(action)) return "staff";
  return "auth";
}
