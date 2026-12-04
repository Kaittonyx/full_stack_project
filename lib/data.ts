// Статичные справочники из data/*.json: категории, ингредиенты конструктора, баннеры акций.
// Меню, пользователи, заказы, корзины, отзывы и промокоды живут в PostgreSQL (см. prisma/schema.prisma),
// а products.json и users.json используются только для первоначального наполнения базы (prisma/seed.ts).

import categoriesJson from "@/data/categories.json";
import productsJson from "@/data/products.json";
import ingredientsJson from "@/data/ingredients.json";
import promosJson from "@/data/promos.json";
import type { Category, Ingredient, Order, OrderItem, Product } from "./types";

export const categories = categoriesJson as Category[];
export const products = productsJson as Product[];
export const ingredients = ingredientsJson as Ingredient[];
export const promos = promosJson;

export function itemsTotal(items: OrderItem[]): number {
  return items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
}

export function orderTotal(order: Order): number {
  return itemsTotal(order.items) + order.deliveryFee - order.discount;
}

