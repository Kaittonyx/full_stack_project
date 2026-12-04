// Жизненный цикл заказа. Здесь только бизнес-логика и работа с базой,
// проверка ролей — в lib/order-actions.ts.
//
// CONFIRMED → PREPARING → (READY) → ASSIGNED_TO_COURIER → OUT_FOR_DELIVERY → DELIVERED
// Из любого не финального статуса можно уйти в CANCELLED.

import { cache } from "react";
import { prisma } from "./prisma";
import type { Order, OrderItem, OrderStatus, StatusChange } from "./types";
import { getCouriers } from "./users";

const FINAL: OrderStatus[] = ["DELIVERED", "CANCELLED"];
export const isFinal = (s: OrderStatus) => FINAL.includes(s);

const ACTIVE_DELIVERY: OrderStatus[] = ["ASSIGNED_TO_COURIER", "OUT_FOR_DELIVERY"];

// Номер заказа для людей: LP-1001, LP-1002...
export const orderNumber = (n: number) => `LP-${1000 + n}`;

type Row = Awaited<ReturnType<typeof prisma.order.findMany>>[number];

function toOrder(row: Row): Order {
  return {
    id: row.id,
    number: orderNumber(row.number),
    customerId: row.customerId,
    status: row.status as OrderStatus,
    createdAt: row.createdAt.toISOString(),
    items: row.items as unknown as OrderItem[],
    deliveryFee: row.deliveryFee,
    discount: row.discount,
    paymentMethod: row.paymentMethod,
    address: row.address,
    addressComment: row.addressComment,
    comment: row.comment,
    courierId: row.courierId,
    history: (row.history as unknown as StatusChange[]) ?? [],
    priority: row.priority,
    loyaltyTier: row.loyaltyTier,
  };
}

// ===== Чтение =====

export const getOrders = cache(async (): Promise<Order[]> => {
  const rows = await prisma.order.findMany({ orderBy: { createdAt: "desc" } });
  return rows.map(toOrder);
});

export async function getOrder(id: string): Promise<Order | undefined> {
  const row = await prisma.order.findUnique({ where: { id } });
  return row ? toOrder(row) : undefined;
}

export async function getOrdersByStatus(...statuses: OrderStatus[]): Promise<Order[]> {
  // На кухне сначала приоритетные заказы (Gold и Platinum), внутри — от старых к новым
  const rows = await prisma.order.findMany({
    where: { status: { in: statuses } },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
  });
  return rows.map(toOrder);
}

export async function getOrdersByCustomer(customerId: string): Promise<Order[]> {
  const rows = await prisma.order.findMany({ where: { customerId }, orderBy: { createdAt: "desc" } });
  return rows.map(toOrder);
}

export async function getOrdersByCourier(courierId: string): Promise<Order[]> {
  const rows = await prisma.order.findMany({ where: { courierId }, orderBy: { createdAt: "desc" } });
  return rows.map(toOrder);
}

export async function hasPreviousOrders(customerId: string): Promise<boolean> {
  const count = await prisma.order.count({ where: { customerId, status: { not: "CANCELLED" } } });
  return count > 0;
}

// ===== Создание =====

export interface NewOrderInput {
  customerId: string;
  items: OrderItem[];
  deliveryFee: number;
  discount: number;
  paymentMethod: string;
  address: string;
  addressComment: string;
  comment: string;
  requestId?: string;
  priority?: boolean;
  loyaltyTier?: string;
}

export async function createOrder(input: NewOrderInput): Promise<{ order: Order; duplicate: boolean }> {
  // Повторная отправка той же формы (двойной клик, обновление страницы) не создаёт второй заказ:
  // у формы уникальный requestId, а в базе на нём уникальный индекс.
  if (input.requestId) {
    const existing = await prisma.order.findUnique({ where: { requestId: input.requestId } });
    if (existing) return { order: toOrder(existing), duplicate: true };
  }

  const now = new Date().toISOString();
  // Оплата в учебном проекте условная, поэтому заказ сразу подтверждён и попадает на кухню
  const history: StatusChange[] = [{ status: "CONFIRMED", at: now, by: input.customerId }];
  try {
    const row = await prisma.order.create({
      data: {
        id: `o-${crypto.randomUUID()}`,
        customerId: input.customerId,
        status: "CONFIRMED",
        items: input.items as object[],
        history: history as object[],
        deliveryFee: input.deliveryFee,
        discount: input.discount,
        paymentMethod: input.paymentMethod,
        address: input.address,
        addressComment: input.addressComment,
        comment: input.comment,
        requestId: input.requestId ?? null,
        priority: input.priority ?? false,
        loyaltyTier: input.loyaltyTier ?? null,
      },
    });
    return { order: toOrder(row), duplicate: false };
  } catch (error) {
    // Две одинаковые отправки пришли одновременно: вторая упёрлась в уникальный индекс
    if (input.requestId) {
      const existing = await prisma.order.findUnique({ where: { requestId: input.requestId } });
      if (existing) return { order: toOrder(existing), duplicate: true };
    }
    throw error;
  }
}

// ===== Смена статуса =====

export type OrderResult = { ok: true; order: Order } | { ok: false; error: string };

type Change = { status?: OrderStatus; courierId?: string | null; by: string; extra?: StatusChange[] };

// Меняет заказ, только если он всё ещё в ожидаемом статусе (защита от гонок:
// два повара одновременно нажали «Принять» — пройдёт только первый).
async function transition(
  id: string,
  check: (o: Order) => string | null,
  change: (o: Order) => Change,
): Promise<OrderResult> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.order.findUnique({ where: { id } });
    if (!row) return { ok: false as const, error: "Заказ не найден" };
    const order = toOrder(row);
    const problem = check(order);
    if (problem) return { ok: false as const, error: problem };

    const c = change(order);
    const at = new Date().toISOString();
    const history = [...(order.history ?? [])];
    if (c.status) history.push({ status: c.status, at, by: c.by });
    if (c.extra) history.push(...c.extra.map((e) => ({ ...e, at })));
    const finalStatus = c.extra?.length ? c.extra[c.extra.length - 1].status : (c.status ?? order.status);

    const updated = await tx.order.updateMany({
      where: { id, status: order.status },
      data: {
        status: finalStatus,
        courierId: c.courierId === undefined ? order.courierId : c.courierId,
        history: history as object[],
      },
    });
    if (updated.count === 0) return { ok: false as const, error: "Заказ уже изменил другой сотрудник" };

    const fresh = await tx.order.findUniqueOrThrow({ where: { id } });
    return { ok: true as const, order: toOrder(fresh) };
  });
}

// Курьер с наименьшим числом активных доставок; при равенстве — первый в списке.
async function pickCourier(): Promise<string | null> {
  const couriers = (await getCouriers()).filter((c) => c.status === "working");
  if (couriers.length === 0) return null;
  const busy = await prisma.order.groupBy({
    by: ["courierId"],
    where: { status: { in: ACTIVE_DELIVERY }, courierId: { not: null } },
    _count: { _all: true },
  });
  const load = (id: string) => busy.find((b) => b.courierId === id)?._count._all ?? 0;
  return couriers.reduce((best, c) => (load(c.id) < load(best.id) ? c : best)).id;
}

export function startCooking(id: string, by: string): Promise<OrderResult> {
  return transition(
    id,
    (o) => (o.status !== "CONFIRMED" ? "Заказ уже в работе" : null),
    () => ({ status: "PREPARING", by }),
  );
}

// Заказ готов → сразу назначаем курьера. Если курьеров нет, заказ остаётся READY
// и его может взять курьер или назначить менеджер.
export async function finishCooking(id: string, by: string): Promise<OrderResult> {
  const courierId = await pickCourier();
  return transition(
    id,
    (o) => (o.status !== "PREPARING" ? "Заказ не на приготовлении" : null),
    () =>
      courierId
        ? {
            status: "READY",
            by,
            courierId,
            extra: [{ status: "ASSIGNED_TO_COURIER", at: "", by: "system" }],
          }
        : { status: "READY", by },
  );
}

// Назначить или переназначить курьера (пока заказ не забрали)
export async function assignCourier(id: string, courierId: string, by: string): Promise<OrderResult> {
  if (!(await getCouriers()).some((c) => c.id === courierId)) {
    return { ok: false, error: "Курьер не найден" };
  }
  return transition(
    id,
    (o) =>
      o.status !== "READY" && o.status !== "ASSIGNED_TO_COURIER"
        ? "Курьера можно назначить только готовому заказу до выезда"
        : null,
    (o) => (o.status === "READY" ? { status: "ASSIGNED_TO_COURIER", by, courierId } : { by, courierId }),
  );
}

// Курьер сам берёт заказ, который остался без курьера
export function takeOrder(id: string, courierId: string): Promise<OrderResult> {
  return transition(
    id,
    (o) => (o.status !== "READY" || o.courierId ? "Заказ уже взят" : null),
    () => ({ status: "ASSIGNED_TO_COURIER", by: courierId, courierId }),
  );
}

export function pickUp(id: string, by: string): Promise<OrderResult> {
  return transition(
    id,
    (o) => (o.status !== "ASSIGNED_TO_COURIER" ? "Заказ не ожидает выезда" : null),
    () => ({ status: "OUT_FOR_DELIVERY", by }),
  );
}

export function deliver(id: string, by: string): Promise<OrderResult> {
  return transition(
    id,
    (o) => (o.status !== "OUT_FOR_DELIVERY" ? "Заказ ещё не в пути" : null),
    () => ({ status: "DELIVERED", by }),
  );
}

// Отмена. allowedFrom ограничивает, из каких статусов можно отменять (клиент — только до кухни).
export function cancel(id: string, by: string, allowedFrom?: OrderStatus[]): Promise<OrderResult> {
  return transition(
    id,
    (o) => {
      if (isFinal(o.status)) return "Заказ уже завершён";
      if (allowedFrom && !allowedFrom.includes(o.status)) return "Заказ уже готовится, отменить нельзя";
      return null;
    },
    () => ({ status: "CANCELLED", by }),
  );
}
