// Наполнение базы: меню, категории, ингредиенты, пользователи с паролями, промокоды
// и (если заказов ещё нет) демо-история заказов с отзывами за последние 45 дней,
// чтобы на сводке и в аналитике были живые графики.
//
// Запуск: npx tsx prisma/seed.ts
// Скрипт можно запускать повторно: существующие записи не дублируются,
// изменённые пароли пользователей не перезаписываются.

import { readFileSync } from "node:fs";
import { prisma } from "../lib/prisma";
import { hashPassword } from "../lib/password";
import { DEMO_PASSWORD } from "../lib/demo";
import { SIZE_STEP_PRICE } from "../lib/menu";
import { DEFAULT_TIERS } from "../lib/loyalty";

const json = <T,>(file: string): T => JSON.parse(readFileSync(file, "utf-8")) as T;

type JsonProduct = {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  emoji?: string;
  image?: string;
  sizes?: string[];
  isAvailable: boolean;
  isPopular: boolean;
};
type JsonUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  status?: string;
  addresses?: unknown[];
};
type JsonCategory = { id: string; name: string; slug: string; emoji: string };
type JsonIngredient = { id: string; name: string; type: string; price: number; emoji: string; isAvailable: boolean };

async function seedCatalog() {
  for (const c of json<JsonCategory[]>("data/categories.json")) {
    await prisma.category.upsert({ where: { id: c.id }, update: c, create: c });
  }
  for (const i of json<JsonIngredient[]>("data/ingredients.json")) {
    await prisma.ingredient.upsert({ where: { id: i.id }, update: i, create: i });
  }
  const products = json<JsonProduct[]>("data/products.json");
  for (const p of products) {
    const data = {
      categoryId: p.categoryId,
      name: p.name,
      description: p.description,
      price: p.price,
      emoji: p.emoji ?? "",
      image: p.image ?? null,
      sizes: p.sizes?.length ? p.sizes.join(",") : null,
      isAvailable: p.isAvailable,
      isPopular: p.isPopular,
    };
    // update: {} — не затираем правки, сделанные через «Управление меню»
    await prisma.product.upsert({ where: { id: p.id }, update: {}, create: { id: p.id, ...data } });
  }
  return products;
}

async function seedUsers() {
  const users = json<JsonUser[]>("data/users.json");
  const hash = await hashPassword(DEMO_PASSWORD);
  for (const u of users) {
    const existing = await prisma.user.findUnique({ where: { id: u.id } });
    if (existing) {
      if (!existing.passwordHash) await prisma.user.update({ where: { id: u.id }, data: { passwordHash: hash } });
      continue;
    }
    await prisma.user.create({
      data: {
        id: u.id,
        name: u.name,
        email: u.email.toLowerCase(),
        phone: u.phone,
        role: u.role,
        status: u.status ?? "working",
        addresses: (u.addresses ?? []) as object[],
        passwordHash: hash,
      },
    });
  }
  return users;
}

async function seedPromos() {
  const promos = [
    { code: "WELCOME10", kind: "percent", value: 10, minSubtotal: 0, firstOrderOnly: true },
    { code: "FRIDAY500", kind: "fixed", value: 500, minSubtotal: 6000, firstOrderOnly: false },
    { code: "PIZZA15", kind: "percent", value: 15, minSubtotal: 9000, firstOrderOnly: false, usageLimit: 100 },
  ];
  for (const p of promos) {
    await prisma.promo.upsert({ where: { code: p.code }, update: {}, create: p });
  }
}

// ===== Демо-история заказов =====

// Простой генератор случайных чисел с зерном: при каждом запуске история одинаковая
let seed = 20261204;
function rand() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}
const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];

const ADDRESSES = [
  "Астана, пр. Кабанбай батыра, 34, кв. 56",
  "Астана, ул. Сыганак, 10, офис 214",
  "Астана, пр. Мангилик Ел, 55/20",
  "Астана, ул. Достык, 13, кв. 8",
  "Астана, пр. Туран, 37, кв. 112",
  "Астана, ул. Кенесары, 40, кв. 3",
];
const COMMENTS = ["", "", "", "Позвоните за 5 минут", "Без лука, пожалуйста", "Домофон не работает, позвоните", ""];
const REVIEW_TEXTS = [
  "Очень вкусно, привезли горячей!",
  "Курьер вежливый, всё быстро.",
  "Пицца супер, тесто тонкое и хрустящее.",
  "Немного задержали доставку, но вкус отличный.",
  "Лучшая пепперони в городе.",
  "",
  "",
  "Закажем ещё!",
];

async function seedOrders(products: JsonProduct[]) {
  if ((await prisma.order.count()) > 0) {
    console.log("Заказы уже есть, демо-история не добавляется");
    return;
  }

  const customers = ["u-customer", "u-customer2", "u-customer3"];
  const cooks = ["u-cook", "u-cook2"];
  const couriers = ["u-courier", "u-courier2"];
  const pizzas = products.filter((p) => p.sizes?.length);
  const others = products.filter((p) => !p.sizes?.length);
  const now = Date.now();
  const MIN = 60 * 1000;

  let created = 0;
  for (let daysAgo = 45; daysAgo >= 0; daysAgo--) {
    const weekday = new Date(now - daysAgo * 86400000).getUTCDay();
    const weekend = weekday === 5 || weekday === 6 || weekday === 0;
    const count = daysAgo === 0 ? 6 : Math.floor((weekend ? 5 : 3) + rand() * 4);

    for (let n = 0; n < count; n++) {
      // Пик заказов вечером: 18–21 по Астане (UTC+5)
      const hourLocal = rand() < 0.6 ? 18 + Math.floor(rand() * 4) : 11 + Math.floor(rand() * 7);
      const day = new Date(now - daysAgo * 86400000);
      day.setUTCHours(hourLocal - 5, Math.floor(rand() * 60), 0, 0);
      if (day.getTime() > now) day.setTime(now - (n + 1) * 25 * MIN);
      const t0 = day.getTime();

      const items = [];
      const pizzaCount = 1 + Math.floor(rand() * 2);
      for (let i = 0; i < pizzaCount; i++) {
        const p = pick(pizzas);
        const sizeIdx = Math.floor(rand() * 3);
        items.push({ name: p.name, size: p.sizes![sizeIdx], quantity: 1, unitPrice: p.price + sizeIdx * SIZE_STEP_PRICE });
      }
      if (rand() < 0.7) {
        const o = pick(others);
        items.push({ name: o.name, quantity: 1 + Math.floor(rand() * 2), unitPrice: o.price });
      }
      const subtotal = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
      const customerId = pick(customers);
      const cookId = pick(cooks);
      const courierId = pick(couriers);

      // Статус: старые заказы доставлены (иногда отменены), сегодняшние ещё в работе
      let status = rand() < 0.07 ? "CANCELLED" : "DELIVERED";
      if (daysAgo === 0) status = ["CONFIRMED", "CONFIRMED", "PREPARING", "ASSIGNED_TO_COURIER", "OUT_FOR_DELIVERY", "DELIVERED"][n] ?? "DELIVERED";

      const at = (m: number) => new Date(t0 + m * MIN).toISOString();
      const history: { status: string; at: string; by: string }[] = [{ status: "CONFIRMED", at: at(0), by: customerId }];
      const flow: [string, number, string][] = [
        ["PREPARING", 3, cookId],
        ["READY", 18, cookId],
        ["ASSIGNED_TO_COURIER", 18, "system"],
        ["OUT_FOR_DELIVERY", 22, courierId],
        ["DELIVERED", 40 + Math.floor(rand() * 15), courierId],
      ];
      if (status === "CANCELLED") {
        history.push({ status: "CANCELLED", at: at(2), by: rand() < 0.5 ? customerId : "u-manager" });
      } else {
        for (const [s, m, by] of flow) {
          history.push({ status: s, at: at(m), by });
          if (s === status) break;
        }
      }
      const hasCourier = ["ASSIGNED_TO_COURIER", "OUT_FOR_DELIVERY", "DELIVERED"].includes(status);

      const order = await prisma.order.create({
        data: {
          id: `o-${crypto.randomUUID()}`,
          customerId,
          status,
          courierId: hasCourier ? courierId : null,
          items,
          history,
          deliveryFee: subtotal >= 8000 ? 0 : 500,
          discount: 0,
          paymentMethod: rand() < 0.65 ? "Картой онлайн" : "Наличными курьеру",
          address: pick(ADDRESSES),
          addressComment: "",
          comment: pick(COMMENTS),
          createdAt: new Date(t0),
        },
      });
      created++;

      // Отзывы примерно на 60% доставленных заказов
      if (status === "DELIVERED" && daysAgo > 0 && rand() < 0.6) {
        const stars = () => (rand() < 0.65 ? 5 : rand() < 0.8 ? 4 : 3);
        const comment = pick(REVIEW_TEXTS);
        const reviewAt = new Date(t0 + 90 * MIN);
        const names = [...new Set(items.map((i) => i.name))];
        await prisma.review.createMany({
          data: [
            ...names.map((dish) => ({ orderId: order.id, customerId, kind: "dish", dish, rating: stars(), comment, createdAt: reviewAt })),
            { orderId: order.id, customerId, kind: "delivery", dish: "", courierId, rating: stars(), comment, createdAt: reviewAt },
          ],
        });
      }
    }
  }
  console.log(`Демо-заказов создано: ${created}`);
}

// Уровни лояльности: если админ уже менял условия, не перезаписываем
async function seedLoyalty() {
  for (const t of DEFAULT_TIERS) {
    await prisma.loyaltyTier.upsert({ where: { id: t.id }, update: {}, create: t });
  }
}

async function main() {
  const products = await seedCatalog();
  const users = await seedUsers();
  await seedPromos();
  await seedLoyalty();
  await seedOrders(products);
  console.log(`Готово: блюд ${products.length}, пользователей ${users.length}. Пароль тестовых аккаунтов: ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
