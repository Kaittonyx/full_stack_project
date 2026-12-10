"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { calcDiscount, getCartId, isValidRecipe, loadCart, priceItem, safeSnapshot, saveCart } from "./cart";
import { audit } from "./audit";
import { getSession } from "./auth";
import { addons, doughNames, MAX_LINE_QTY } from "./menu";
import { hasPreviousOrders } from "./orders";
import { getProducts } from "./products-db";
import type { CartItem, PizzaRecipeInput } from "./types";
import { describePromo, findPromo } from "./promos";

async function ensureCartId(): Promise<string> {
  const existing = await getCartId();
  if (existing) return existing;
  const id = randomUUID();
  const store = await cookies();
  store.set("cart_id", id, { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax", httpOnly: true });
  return id;
}

// Пишем действие в журнал, если пользователь вошёл (гостей не записываем)
async function log(action: string, details = "") {
  const { user } = await getSession();
  if (user) await audit(user.id, action, details);
}

function done() {
  revalidatePath("/", "layout");
}

function sanitizeNames(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 40)).slice(0, 20);
}

const MAX_LINES = 30;

async function addLine(cartId: string, line: CartItem): Promise<boolean> {
  const cart = await loadCart(cartId);
  const same = cart.items.find((i) => i.key === line.key);
  if (same) same.quantity = Math.min(same.quantity + line.quantity, MAX_LINE_QTY);
  else if (cart.items.length >= MAX_LINES) return false;
  else cart.items.push(line);
  await saveCart(cartId, cart);
  return true;
}

export async function addToCart(input: {
  productId: string;
  size?: string;
  dough?: string;
  extras?: string[];
  removed?: string[];
}): Promise<{ ok: boolean }> {
  const product = (await getProducts()).find((p) => p.id === String(input.productId));
  if (!product || !product.isAvailable) return { ok: false };

  const hasSizes = Boolean(product.sizes?.length);
  const size = hasSizes ? input.size : undefined;
  if (hasSizes && !product.sizes?.includes(size ?? "")) return { ok: false };

  const dough = hasSizes && input.dough && doughNames.includes(input.dough) ? input.dough : undefined;
  const extras = hasSizes
    ? sanitizeNames(input.extras).filter((n) => addons.some((a) => a.name === n)).sort()
    : [];
  const removed = hasSizes ? sanitizeNames(input.removed).sort() : [];

  const key = [product.id, size ?? "", dough ?? "", extras.join("+"), removed.join("+")].join("|");
  const ok = await addLine(await ensureCartId(), {
    key,
    kind: "product",
    productId: product.id,
    size,
    dough,
    extras,
    removed,
    quantity: 1,
  });
  if (ok) await log("Добавил в корзину", `${product.name}${size ? `, ${size}` : ""}`);
  done();
  return { ok };
}

// image — «фото» пиццы из конструктора (необязательно)
export async function addCustomPizza(
  recipe: PizzaRecipeInput,
  image?: string,
): Promise<{ ok: boolean; price?: number }> {
  const clean: PizzaRecipeInput = {
    doughId: String(recipe.doughId),
    size: Number(recipe.size),
    // Данные пришли из браузера — не доверяем: берём только массив строк
    sauceIds: (Array.isArray(recipe.sauceIds) ? recipe.sauceIds : recipe.sauceId ? [recipe.sauceId] : [])
      .map(String)
      .slice(0, 10),
    cheeseIds: (recipe.cheeseIds ?? []).map(String),
    toppings: (recipe.toppings ?? []).map((t) => ({ ingredientId: String(t.ingredientId), count: Number(t.count) })),
  };
  if (!isValidRecipe(clean)) return { ok: false };

  const item: CartItem = {
    key: `custom|${randomUUID()}`,
    kind: "custom",
    recipe: clean,
    image: safeSnapshot(image),
    quantity: 1,
  };
  const priced = priceItem(item, []);
  if (!priced) return { ok: false };

  const ok = await addLine(await ensureCartId(), item);
  if (ok) await log("Добавил в корзину", "Своя пицца из конструктора");
  done();
  return { ok, price: priced.unitPrice };
}

export async function changeQuantity(formData: FormData) {
  const id = await getCartId();
  if (!id) return;
  const key = String(formData.get("key"));
  const delta = Number(formData.get("delta")) > 0 ? 1 : -1;
  const cart = await loadCart(id);
  const line = cart.items.find((i) => i.key === key);
  if (!line) return;
  line.quantity = Math.min(line.quantity + delta, MAX_LINE_QTY);
  if (line.quantity < 1) cart.items = cart.items.filter((i) => i.key !== key);
  await saveCart(id, cart);
  await log("Изменил количество в корзине", `${line.quantity < 1 ? "убрал позицию" : `×${line.quantity}`}`);
  done();
}

export async function removeFromCart(formData: FormData) {
  const id = await getCartId();
  if (!id) return;
  const key = String(formData.get("key"));
  const cart = await loadCart(id);
  cart.items = cart.items.filter((i) => i.key !== key);
  await saveCart(id, cart);
  await log("Убрал из корзины");
  done();
}

export async function applyPromo(_prev: { message: string; ok: boolean }, formData: FormData) {
  const id = await getCartId();
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  if (!id) return { ok: false, message: "Корзина пуста" };
  const cart = await loadCart(id);
  if (!code) {
    delete cart.promo;
    await saveCart(id, cart);
    done();
    return { ok: true, message: "Промокод убран" };
  }
  const promo = await findPromo(code);
  if (!promo) return { ok: false, message: "Такого промокода нет" };

  const { user } = await getSession();
  const prev = user ? await hasPreviousOrders(user.id) : false;
  const catalog = await getProducts();
  const subtotal = cart.items.reduce((sum, i) => sum + (priceItem(i, catalog)?.unitPrice ?? 0) * i.quantity, 0);
  const check = await calcDiscount(code, subtotal, prev);
  if (check.error) return { ok: false, message: check.error };

  cart.promo = code;
  await saveCart(id, cart);
  await log("Применил промокод в корзине", code);
  done();
  return { ok: true, message: `Применён: ${describePromo(promo)}` };
}
