"use server";

import { revalidatePath } from "next/cache";
import { audit } from "./audit";
import { getSession } from "./auth";
import { getTiers, TIER_IDS } from "./loyalty";
import { canAccess } from "./permissions";
import { prisma } from "./prisma";

export type LoyaltyState = { ok: boolean; message: string };

// Программой лояльности управляет только администратор
async function requireAdmin() {
  const { role, user } = await getSession();
  return user && canAccess(role, "/admin/loyalty") ? user : null;
}

const int = (fd: FormData, key: string) => Number(String(fd.get(key) ?? "").trim());
const isInt = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

// Сохранить пороги и привилегии одного уровня
export async function saveTier(_prev: LoyaltyState, formData: FormData): Promise<LoyaltyState> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "Нет доступа" };

  const id = String(formData.get("id") ?? "");
  if (!TIER_IDS.includes(id)) return { ok: false, message: "Неизвестный уровень" };

  const name = String(formData.get("name") ?? "").trim();
  const minOrders = int(formData, "minOrders");
  const minSpent = int(formData, "minSpent");
  const discountPercent = int(formData, "discountPercent");
  const perks = String(formData.get("perks") ?? "").trim();
  const freeDelivery = formData.get("freeDelivery") === "on";
  const priority = formData.get("priority") === "on";

  if (name.length < 2 || name.length > 20) return { ok: false, message: "Название: от 2 до 20 символов" };
  if (!isInt(minOrders, 0, 10000)) return { ok: false, message: "Заказов: целое число от 0 до 10 000" };
  if (!isInt(minSpent, 0, 100_000_000)) return { ok: false, message: "Сумма: целое число от 0" };
  if (!isInt(discountPercent, 0, 30)) return { ok: false, message: "Скидка: от 0 до 30%" };
  if (perks.length > 120) return { ok: false, message: "Бонусы: не длиннее 120 символов" };

  // Пороги должны расти от уровня к уровню, иначе клиент «перепрыгнет» уровень
  const tiers = await getTiers();
  const sort = TIER_IDS.indexOf(id);
  if (sort === 0 && (minOrders !== 0 || minSpent !== 0)) {
    return { ok: false, message: "Начальный уровень доступен всем: пороги должны быть 0" };
  }
  const prev = tiers.find((t) => t.sort === sort - 1);
  const next = tiers.find((t) => t.sort === sort + 1);
  if (prev && (minOrders < prev.minOrders || minSpent < prev.minSpent || (minOrders === prev.minOrders && minSpent === prev.minSpent))) {
    return { ok: false, message: `Пороги должны быть выше, чем у уровня ${prev.name}` };
  }
  if (next && (minOrders > next.minOrders || minSpent > next.minSpent || (minOrders === next.minOrders && minSpent === next.minSpent))) {
    return { ok: false, message: `Пороги должны быть ниже, чем у уровня ${next.name}` };
  }
  if (prev && discountPercent < prev.discountPercent) {
    return { ok: false, message: `Скидка не может быть меньше, чем у ${prev.name}` };
  }
  if (next && discountPercent > next.discountPercent) {
    return { ok: false, message: `Скидка не может быть больше, чем у ${next.name}` };
  }

  // Если в базе уровней ещё нет, сначала кладём все уровни по умолчанию
  if ((await prisma.loyaltyTier.count()) === 0) {
    await prisma.loyaltyTier.createMany({ data: tiers, skipDuplicates: true });
  }
  const data = { name, minOrders, minSpent, discountPercent, freeDelivery, priority, perks };
  await prisma.loyaltyTier.upsert({ where: { id }, update: data, create: { id, sort, ...data } });

  await audit(
    admin.id,
    "Изменил уровень лояльности",
    `${name}: от ${minOrders} заказов, ${minSpent} ₸, −${discountPercent}%${freeDelivery ? ", бесплатная доставка" : ""}${priority ? ", приоритет" : ""}`,
  );
  revalidatePath("/", "layout");
  return { ok: true, message: "Сохранено" };
}

// Назначить клиенту уровень вручную (например, VIP-гостю) или вернуть автоматический расчёт
export async function setCustomerTier(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (!admin) return;

  const userId = String(formData.get("userId") ?? "");
  const value = String(formData.get("tier") ?? "auto");
  const tierId = value === "auto" ? null : value;
  if (tierId && !TIER_IDS.includes(tierId)) return;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, role: true } });
  if (!user || user.role !== "customer") return;

  await prisma.user.update({ where: { id: userId }, data: { loyaltyTierId: tierId } });
  const tierName = tierId ? (await getTiers()).find((t) => t.id === tierId)?.name : "автоматически";
  await audit(admin.id, "Назначил уровень лояльности", `${user.name}: ${tierName}`);
  revalidatePath("/", "layout");
}
