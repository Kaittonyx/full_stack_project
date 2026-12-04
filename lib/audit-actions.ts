"use server";

import { audit } from "./audit";
import { getSession } from "./auth";
import { prisma } from "./prisma";

// Разделы, переходы по которым пишем в журнал. Ищем самый длинный подходящий префикс.
const SECTIONS: Record<string, string> = {
  "/": "Главная",
  "/catalog": "Каталог",
  "/builder": "Конструктор пиццы",
  "/cart": "Корзина",
  "/checkout": "Оформление заказа",
  "/orders": "Мои заказы",
  "/profile": "Личный кабинет",
  "/kitchen": "Кухня",
  "/courier": "Доставки",
  "/manager": "Заказы (менеджер)",
  "/manager/menu": "Меню (управление)",
  "/admin": "Панель администратора",
  "/admin/staff": "Сотрудники",
  "/admin/analytics": "Аналитика",
  "/admin/promos": "Промокоды (управление)",
};

function sectionOf(path: string): string | null {
  if (path === "/") return SECTIONS["/"];
  const keys = Object.keys(SECTIONS)
    .filter((k) => k !== "/" && (path === k || path.startsWith(`${k}/`)))
    .sort((a, b) => b.length - a.length);
  return keys.length ? SECTIONS[keys[0]] : null;
}

// Вызывается из PageTracker при смене страницы. Гостей не пишем; один и тот же
// раздел подряд (обновление страницы) в течение минуты не дублируем.
export async function trackVisit(path: string): Promise<void> {
  const { user } = await getSession();
  if (!user || typeof path !== "string") return;
  const name = sectionOf(path.slice(0, 200));
  if (!name) return;

  const recent = await prisma.auditLog.findFirst({
    where: { actorId: user.id, action: "Открыл раздел", details: name, at: { gt: new Date(Date.now() - 60_000) } },
    select: { id: true },
  });
  if (recent) return;
  await audit(user.id, "Открыл раздел", name);
}
