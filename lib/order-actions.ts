"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { registerPromoUse } from "./promos";
import { audit } from "./audit";
import { deleteCart, getCartId, getStoredCart, summarize, toOrderItems } from "./cart";
import { getSession } from "./auth";
import { getLoyalty } from "./loyalty";
import { paymentMethods } from "./menu";
import {
  assignCourier as assignCourierDb,
  cancel,
  createOrder,
  deliver,
  finishCooking,
  getOrdersByCourier,
  getOrdersByCustomer,
  hasPreviousOrders,
  pickUp,
  startCooking,
  takeOrder as takeOrderDb,
  type OrderResult,
} from "./orders";
import type { Role } from "./permissions";

function refresh() {
  revalidatePath("/", "layout");
}

async function requireRole(allowed: Role[]) {
  const { role, user } = await getSession();
  if (!user || !allowed.includes(role)) return null;
  return user;
}

function idOf(formData: FormData): string {
  return String(formData.get("id") ?? "");
}

async function finish(result: Promise<OrderResult>, actorId: string, action: string): Promise<void> {
  // Ошибки (например, заказ уже взят другим) не показываем: страница обновится
  // и покажет актуальное состояние. Успешные действия пишем в журнал.
  const r = await result;
  if (r.ok) await audit(actorId, action, `${r.order.number} → ${r.order.status}`);
  refresh();
}

// ===== Клиент =====

export interface CheckoutState {
  error?: string;
}

export async function placeOrder(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const user = await requireRole(["customer"]);
  if (!user) return { error: "Оформлять заказы могут только клиенты. Войдите как клиент." };

  const address = String(formData.get("address") ?? "").trim();
  const addressComment = String(formData.get("addressComment") ?? "").trim();
  const comment = String(formData.get("comment") ?? "").trim();
  const paymentMethod = String(formData.get("paymentMethod") ?? "");

  if (address.length < 5) return { error: "Укажите адрес доставки" };
  if (!paymentMethods.includes(paymentMethod)) return { error: "Выберите способ оплаты" };
  if (address.length > 200 || addressComment.length > 200 || comment.length > 300) {
    return { error: "Слишком длинный текст в одном из полей" };
  }

  const cart = await getStoredCart();
  const { tier } = await getLoyalty(user.id);
  const summary = await summarize(cart, await hasPreviousOrders(user.id), tier);
  if (summary.lines.length === 0) return { error: "Корзина пуста или товары больше недоступны" };
  if (summary.promoError) return { error: `Промокод: ${summary.promoError}. Уберите его в корзине.` };

  const requestId = String(formData.get("requestId") ?? "").slice(0, 64) || undefined;
  const { order, duplicate } = await createOrder({
    requestId,
    customerId: user.id,
    items: toOrderItems(summary.lines),
    deliveryFee: summary.deliveryFee,
    discount: summary.discount,
    paymentMethod,
    address,
    addressComment,
    comment,
    priority: tier.priority,
    loyaltyTier: tier.id,
  });

  if (!duplicate) {
    // Промокод считаем использованным, только если скидка действительно пришла от него
    if (cart.promo && summary.discountSource === "promo") await registerPromoUse(cart.promo);
    await audit(user.id, "Оформил заказ", `${order.number}, ${summary.total} ₸`);
  }

  const cartId = await getCartId();
  if (cartId) await deleteCart(cartId);
  refresh();
  redirect(`/orders?placed=${encodeURIComponent(order.number)}`);
}

export async function cancelMyOrder(formData: FormData) {
  const user = await requireRole(["customer"]);
  if (!user) return;
  const id = idOf(formData);
  // Клиент может отменить только свой заказ и только пока кухня его не взяла
  const mine = (await getOrdersByCustomer(user.id)).some((o) => o.id === id);
  if (!mine) return;
  await finish(cancel(id, user.id, ["PENDING", "CONFIRMED"]), user.id, "Отменил свой заказ");
}

// ===== Кухня =====

export async function kitchenStart(formData: FormData) {
  const user = await requireRole(["cook", "manager", "admin"]);
  if (!user) return;
  await finish(startCooking(idOf(formData), user.id), user.id, "Принял заказ на кухне");
}

export async function kitchenFinish(formData: FormData) {
  const user = await requireRole(["cook", "manager", "admin"]);
  if (!user) return;
  await finish(finishCooking(idOf(formData), user.id), user.id, "Отметил заказ готовым");
}

// ===== Курьер =====

export async function courierTake(formData: FormData) {
  const user = await requireRole(["courier"]);
  if (!user) return;
  await finish(takeOrderDb(idOf(formData), user.id), user.id, "Взял заказ на доставку");
}

async function ownsOrder(userId: string, role: Role, orderId: string) {
  if (role !== "courier") return true; // менеджер и админ могут двигать любой заказ
  return (await getOrdersByCourier(userId)).some((o) => o.id === orderId);
}

export async function courierPickUp(formData: FormData) {
  const user = await requireRole(["courier", "manager", "admin"]);
  if (!user) return;
  const { role } = await getSession();
  if (!(await ownsOrder(user.id, role, idOf(formData)))) return;
  await finish(pickUp(idOf(formData), user.id), user.id, "Забрал заказ, выехал");
}

export async function courierDeliver(formData: FormData) {
  const user = await requireRole(["courier", "manager", "admin"]);
  if (!user) return;
  const { role } = await getSession();
  if (!(await ownsOrder(user.id, role, idOf(formData)))) return;
  await finish(deliver(idOf(formData), user.id), user.id, "Доставил заказ");
}

// ===== Менеджер / админ =====

export async function managerAssignCourier(formData: FormData) {
  const user = await requireRole(["manager", "admin"]);
  if (!user) return;
  await finish(
    assignCourierDb(idOf(formData), String(formData.get("courierId") ?? ""), user.id),
    user.id,
    "Назначил курьера",
  );
}

export async function managerCancel(formData: FormData) {
  const user = await requireRole(["manager", "admin"]);
  if (!user) return;
  await finish(cancel(idOf(formData), user.id), user.id, "Отменил заказ");
}
