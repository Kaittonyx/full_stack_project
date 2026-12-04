// Программа лояльности: уровни Bronze → Silver → Gold → Platinum.
// Уровень считается по доставленным заказам клиента. Админ может поменять пороги
// и привилегии уровней, а также вручную назначить уровень конкретному клиенту.

import { cache } from "react";
import { orderTotal } from "./data";
import { prisma } from "./prisma";
import type { Order, OrderItem } from "./types";

export interface Tier {
  id: string;
  name: string;
  sort: number;
  minOrders: number;
  minSpent: number;
  discountPercent: number;
  freeDelivery: boolean;
  priority: boolean;
  perks: string;
}

// Уровни по умолчанию. Если в базе таблица пустая, работаем с ними.
export const DEFAULT_TIERS: Tier[] = [
  { id: "bronze", name: "Bronze", sort: 0, minOrders: 0, minSpent: 0, discountPercent: 0, freeDelivery: false, priority: false, perks: "Участие в акциях и промокодах" },
  { id: "silver", name: "Silver", sort: 1, minOrders: 10, minSpent: 0, discountPercent: 3, freeDelivery: false, priority: false, perks: "Ранний доступ к новинкам меню" },
  { id: "gold", name: "Gold", sort: 2, minOrders: 50, minSpent: 0, discountPercent: 5, freeDelivery: true, priority: true, perks: "Десерт в подарок на день рождения" },
  { id: "platinum", name: "Platinum", sort: 3, minOrders: 100, minSpent: 0, discountPercent: 10, freeDelivery: true, priority: true, perks: "Личный менеджер и закрытые дегустации" },
];

export const TIER_IDS = DEFAULT_TIERS.map((t) => t.id);

// Все уровни по порядку. cache — один запрос к базе на одну загрузку страницы.
export const getTiers = cache(async (): Promise<Tier[]> => {
  const rows = await prisma.loyaltyTier.findMany({ orderBy: { sort: "asc" } });
  return rows.length ? rows : DEFAULT_TIERS;
});

// ===== Статистика клиента =====

export interface LoyaltyStats {
  orders: number; // доставленные заказы
  spent: number; // сколько потрачено на доставленные заказы, ₸
}

// Засчитываем только доставленные заказы: отменённый заказ уровень не поднимает
export function statsFromOrders(orders: Order[]): LoyaltyStats {
  const done = orders.filter((o) => o.status === "DELIVERED");
  return { orders: done.length, spent: done.reduce((s, o) => s + orderTotal(o), 0) };
}

async function statsFor(customerId: string): Promise<LoyaltyStats> {
  const rows = await prisma.order.findMany({
    where: { customerId, status: "DELIVERED" },
    select: { items: true, deliveryFee: true, discount: true },
  });
  const spent = rows.reduce((sum, r) => {
    const items = r.items as unknown as OrderItem[];
    return sum + items.reduce((s, i) => s + i.unitPrice * i.quantity, 0) + r.deliveryFee - r.discount;
  }, 0);
  return { orders: rows.length, spent };
}

// Уровень достигнут, если выполнены оба порога
export const reached = (t: Tier, s: LoyaltyStats) => s.orders >= t.minOrders && s.spent >= t.minSpent;

// Самый высокий уровень, который клиент заработал заказами
export function earnedTier(tiers: Tier[], s: LoyaltyStats): Tier {
  return tiers.filter((t) => reached(t, s)).at(-1) ?? tiers[0];
}

export interface Loyalty {
  tier: Tier; // действующий уровень
  earned: Tier; // заработанный заказами
  manual: boolean; // уровень назначен админом
  next: Tier | null; // следующий уровень
  stats: LoyaltyStats;
  progress: number; // 0..100 — путь до следующего уровня
  ordersLeft: number;
  spentLeft: number;
}

export function buildLoyalty(tiers: Tier[], stats: LoyaltyStats, overrideId?: string | null): Loyalty {
  const earned = earnedTier(tiers, stats);
  const override = overrideId ? tiers.find((t) => t.id === overrideId) : undefined;
  const tier = override ?? earned;
  const next = tiers.find((t) => t.sort > tier.sort) ?? null;

  let progress = 100;
  let ordersLeft = 0;
  let spentLeft = 0;
  if (next) {
    ordersLeft = Math.max(0, next.minOrders - stats.orders);
    spentLeft = Math.max(0, next.minSpent - stats.spent);
    // Прогресс по каждому условию отдельно, берём то, что выполнено хуже
    const part = (have: number, from: number, to: number) =>
      to <= from ? 1 : Math.min(1, Math.max(0, (have - from) / (to - from)));
    const p = Math.min(
      part(stats.orders, tier.minOrders, next.minOrders),
      part(stats.spent, tier.minSpent, next.minSpent),
    );
    progress = Math.round(p * 100);
  }
  return { tier, earned, manual: Boolean(override), next, stats, progress, ordersLeft, spentLeft };
}

// Уровень одного клиента. cache — корзина, шапка и оформление на одной странице не считают его дважды.
export const getLoyalty = cache(async (customerId: string): Promise<Loyalty> => {
  const [tiers, stats, user] = await Promise.all([
    getTiers(),
    statsFor(customerId),
    prisma.user.findUnique({ where: { id: customerId }, select: { loyaltyTierId: true } }),
  ]);
  return buildLoyalty(tiers, stats, user?.loyaltyTierId);
});

// ===== Для админа =====

export interface CustomerLoyalty {
  id: string;
  name: string;
  email: string;
  loyalty: Loyalty;
  overrideId: string | null;
}

export async function getCustomersLoyalty(orders: Order[]): Promise<CustomerLoyalty[]> {
  const [tiers, customers] = await Promise.all([
    getTiers(),
    prisma.user.findMany({
      where: { role: "customer" },
      select: { id: true, name: true, email: true, loyaltyTierId: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const byCustomer = new Map<string, Order[]>();
  for (const o of orders) byCustomer.set(o.customerId, [...(byCustomer.get(o.customerId) ?? []), o]);
  return customers.map((c) => ({
    id: c.id,
    name: c.name,
    email: c.email,
    overrideId: c.loyaltyTierId,
    loyalty: buildLoyalty(tiers, statsFromOrders(byCustomer.get(c.id) ?? []), c.loyaltyTierId),
  }));
}

// Короткое описание привилегий уровня: «−5% · бесплатная доставка · приоритет»
export function tierBenefits(t: Tier): string[] {
  const list: string[] = [];
  if (t.discountPercent > 0) list.push(`Скидка ${t.discountPercent}% на каждый заказ`);
  if (t.freeDelivery) list.push("Бесплатная доставка");
  if (t.priority) list.push("Приоритет: заказ готовят и везут первым");
  if (t.perks.trim()) list.push(t.perks.trim());
  return list;
}
