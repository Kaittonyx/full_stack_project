// Корзина: хранение по cookie "cart_id" + серверный расчёт цен.
// Цены в корзине не хранятся — их всегда считает сервер по каталогу.

import { cookies } from "next/headers";
import { calcPrice, doughs, MAX_PER_INGREDIENT, MAX_TOTAL_PIECES, recipeSauces, sizes } from "./builder";
import { ingredients } from "./data";
import { prisma } from "./prisma";
import { getProducts } from "./products-db";
import {
  addons,
  DELIVERY_FEE,
  doughNames,
  FREE_DELIVERY_FROM,
  SIZE_STEP_PRICE,
} from "./menu";
import type { CartItem, OrderItem, PizzaRecipeInput, Product } from "./types";
import { evaluatePromo, findPromo } from "./promos";
import type { Tier } from "./loyalty";

const CART_COOKIE = "cart_id";

export interface StoredCart {
  items: CartItem[];
  promo?: string;
}

// Корзина лежит в таблице Cart, ключ — случайный id из cookie (у гостя тоже есть корзина)
export async function loadCart(id: string): Promise<StoredCart> {
  const row = await prisma.cart.findUnique({ where: { id } });
  if (!row) return { items: [] };
  return { items: (row.items as unknown as CartItem[]) ?? [], promo: row.promo ?? undefined };
}

export async function saveCart(id: string, cart: StoredCart): Promise<void> {
  const data = { items: cart.items as object[], promo: cart.promo ?? null };
  await prisma.cart.upsert({ where: { id }, update: data, create: { id, ...data } });
}

export async function deleteCart(id: string): Promise<void> {
  await prisma.cart.deleteMany({ where: { id } });
}

export async function getCartId(): Promise<string | null> {
  const store = await cookies();
  return store.get(CART_COOKIE)?.value ?? null;
}

export async function getStoredCart(): Promise<StoredCart> {
  const id = await getCartId();
  if (!id) return { items: [] };
  return loadCart(id);
}

export async function getCartCount(): Promise<number> {
  const cart = await getStoredCart();
  return cart.items.reduce((sum, i) => sum + i.quantity, 0);
}

// ===== Цена одной строки =====

export interface PricedLine {
  item: CartItem;
  name: string;
  size?: string;
  details?: string;
  unitPrice: number;
  image?: string;
  emoji: string;
}

// «Фото» своей пиццы приходит из браузера, поэтому проверяем: это картинка
// в формате data:image/... и не больше ~150 КБ. Иначе просто не показываем.
const SNAPSHOT = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
export function safeSnapshot(image: unknown): string | undefined {
  return typeof image === "string" && image.length <= 200_000 && SNAPSHOT.test(image) ? image : undefined;
}

// catalog — актуальное меню из базы. Цену считает только сервер.
export function priceItem(item: CartItem, catalog: Product[]): PricedLine | null {
  if (item.kind === "custom") {
    if (!item.recipe || !isValidRecipe(item.recipe)) return null;
    const r = item.recipe;
    const byId = new Map(ingredients.map((i) => [i.id, i]));
    const details = [
      doughs.find((d) => d.id === r.doughId)?.name,
      recipeSauces(r)
        .map((id) => byId.get(id)?.name)
        .join(" + ") || undefined,
      ...r.cheeseIds.map((id) => byId.get(id)?.name),
      ...r.toppings.filter((t) => t.count > 0).map((t) => `${byId.get(t.ingredientId)?.name} ×${t.count}`),
    ]
      .filter(Boolean)
      .join(", ");
    return {
      item,
      name: "Своя пицца",
      size: `${r.size} см`,
      details,
      unitPrice: calcPrice(r, ingredients),
      image: safeSnapshot(item.image),
      emoji: "🍕",
    };
  }

  const product = catalog.find((p) => p.id === item.productId);
  if (!product || !product.isAvailable) return null;

  let unitPrice = product.price;
  if (product.sizes?.length) {
    const idx = product.sizes.indexOf(item.size ?? "");
    if (idx === -1) return null;
    unitPrice += idx * SIZE_STEP_PRICE;
  }
  const extras = (item.extras ?? []).flatMap((name) => {
    const a = addons.find((x) => x.name === name);
    return a ? [a] : [];
  });
  unitPrice += extras.reduce((sum, a) => sum + a.price, 0);

  const parts: string[] = [];
  if (item.dough && doughNames.includes(item.dough)) parts.push(`${item.dough} тесто`);
  if (extras.length) parts.push(`+ ${extras.map((a) => a.name).join(", ")}`);
  if (item.removed?.length) parts.push(`без: ${item.removed.join(", ")}`);

  return {
    item,
    name: product.name,
    size: product.sizes?.length ? item.size : undefined,
    details: parts.join("; ") || undefined,
    unitPrice,
    image: product.image,
    emoji: product.emoji,
  };
}

export function isValidRecipe(r: PizzaRecipeInput): boolean {
  if (!doughs.some((d) => d.id === r.doughId)) return false;
  if (!sizes.some((s) => s.value === r.size)) return false;
  const usable = new Map(ingredients.filter((i) => i.isAvailable).map((i) => [i.id, i]));
  const sauceIds = recipeSauces(r);
  if (new Set(sauceIds).size !== sauceIds.length) return false; // один соус дважды — подделка
  if (!sauceIds.every((id) => usable.get(id)?.type === "sauce")) return false;
  if (new Set(r.cheeseIds).size !== r.cheeseIds.length) return false;
  if (!r.cheeseIds.every((id) => usable.get(id)?.type === "cheese")) return false;
  let total = 0;
  const seen = new Set<string>();
  for (const t of r.toppings) {
    const type = usable.get(t.ingredientId)?.type;
    if (type !== "meat" && type !== "vegetable") return false;
    if (seen.has(t.ingredientId)) return false;
    seen.add(t.ingredientId);
    if (!Number.isInteger(t.count) || t.count < 1 || t.count > MAX_PER_INGREDIENT) return false;
    total += t.count;
  }
  return total <= MAX_TOTAL_PIECES;
}

// ===== Итоги корзины =====

// Возвращает скидку в ₸ или причину, по которой код не подходит.
export async function calcDiscount(
    code: string | undefined,
    subtotal: number,
    hasPreviousOrders: boolean,
): Promise<{ discount: number; error?: string }> {
  if (!code) return { discount: 0 };
  const promo = await findPromo(code);
  if (!promo) return { discount: 0, error: "Такого промокода нет" };
  return await evaluatePromo(promo, subtotal, hasPreviousOrders);
}

export interface CartSummary {
  lines: PricedLine[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  discountSource?: "promo" | "loyalty"; // откуда скидка: промокод или уровень лояльности
  promo?: string;
  promoError?: string;
  promoNotUsed?: boolean; // промокод верный, но скидка уровня больше — применили её
  tier?: Tier;
  freeDeliveryByTier?: boolean;
  total: number;
}

// tier — уровень лояльности клиента (у гостя его нет).
// Скидки не складываются: применяем большую из скидки промокода и скидки уровня.
export async function summarize(cart: StoredCart, hasPreviousOrders: boolean, tier?: Tier): Promise<CartSummary> {
  const catalog = await getProducts();
  const lines = cart.items.flatMap((i) => {
    const l = priceItem(i, catalog);
    return l ? [l] : [];
  });
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.item.quantity, 0);

  const promo = await calcDiscount(cart.promo, subtotal, hasPreviousOrders);
  const loyaltyDiscount = tier ? Math.round((subtotal * tier.discountPercent) / 100) : 0;
  const useLoyalty = loyaltyDiscount > 0 && loyaltyDiscount >= promo.discount;
  const discount = useLoyalty ? loyaltyDiscount : promo.discount;
  const discountSource = discount === 0 ? undefined : useLoyalty ? "loyalty" : "promo";

  const afterDiscount = subtotal - discount;
  const freeDeliveryByTier = Boolean(tier?.freeDelivery);
  const deliveryFee =
    lines.length === 0 || freeDeliveryByTier || afterDiscount >= FREE_DELIVERY_FROM ? 0 : DELIVERY_FEE;
  return {
    lines,
    subtotal,
    deliveryFee,
    discount,
    discountSource,
    promo: cart.promo,
    promoError: promo.error,
    promoNotUsed: Boolean(cart.promo && !promo.error && useLoyalty),
    tier,
    freeDeliveryByTier,
    total: afterDiscount + deliveryFee,
  };
}

export function toOrderItems(lines: PricedLine[]): OrderItem[] {
  return lines.map((l) => ({
    name: l.name,
    size: l.size,
    details: l.details,
    quantity: l.item.quantity,
    unitPrice: l.unitPrice,
    // «Фото» сохраняем только у своей пиццы: у обычных блюд картинка есть в меню
    ...(l.item.kind === "custom" && l.image ? { image: l.image } : {}),
  }));
}
