import { cache } from "react";
import { categories } from "@/lib/data";
import { prisma } from "@/lib/prisma";
import type { Product } from "@/lib/types";

type Row = Awaited<ReturnType<typeof prisma.product.findMany>>[number];

function toProduct(row: Row): Product {
    return {
        id: row.id,
        categoryId: row.categoryId,
        name: row.name,
        description: row.description,
        price: row.price,
        emoji: row.emoji,
        image: row.image ?? undefined,
        ingredients: [],
        sizes: row.sizes ? row.sizes.split(",").map((s: string) => s.trim()) : undefined,
        isAvailable: row.isAvailable,
        isPopular: row.isPopular,
    };
}

// Меню целиком; в рамках одного запроса читается из базы один раз
// Порядок как в меню: сначала пиццы, потом напитки, закуски, десерты, соусы; внутри категории — хиты выше
const CATEGORY_ORDER = categories.map((c) => c.id);

export const getProducts = cache(async (): Promise<Product[]> => {
    const rows = await prisma.product.findMany();
    const rank = (id: string) => {
        const i = CATEGORY_ORDER.indexOf(id);
        return i === -1 ? CATEGORY_ORDER.length : i;
    };
    return rows
        .map(toProduct)
        .sort(
            (a, b) =>
                rank(a.categoryId) - rank(b.categoryId) ||
                Number(b.isPopular) - Number(a.isPopular) ||
                a.name.localeCompare(b.name, "ru"),
        );
});

export async function getProductById(id: string): Promise<Product | undefined> {
    const row = await prisma.product.findUnique({ where: { id } });
    return row ? toProduct(row) : undefined;
}

export async function createProductInDb(product: Product): Promise<void> {
    await prisma.product.create({
        data: {
            id: product.id,
            categoryId: product.categoryId,
            name: product.name,
            description: product.description,
            price: product.price,
            emoji: product.emoji,
            image: product.image ?? null,
            sizes: product.sizes?.length ? product.sizes.join(",") : null,
            isAvailable: product.isAvailable,
            isPopular: product.isPopular,
        },
    });
}

export async function deleteProductFromDb(id: string): Promise<void> {
    await prisma.product.deleteMany({ where: { id } });
}
export async function updateProductInDb(
    id: string,
    patch: Omit<Product, "id" | "ingredients">,
): Promise<void> {
    await prisma.product.updateMany({
        where: { id },
        data: {
            categoryId: patch.categoryId,
            name: patch.name,
            description: patch.description,
            price: patch.price,
            emoji: patch.emoji,
            image: patch.image ?? null,
            sizes: patch.sizes?.length ? patch.sizes.join(",") : null,
            isAvailable: patch.isAvailable,
            isPopular: patch.isPopular,
        },
    });
}