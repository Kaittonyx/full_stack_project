"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { canAccess } from "@/lib/permissions";
import { createPromo, deletePromo, setPromoActive } from "@/lib/promos";

export type PromoFormState = { ok: boolean; message: string };

async function allowed(): Promise<string | null> {
    const { role, user } = await getSession();
    return user && canAccess(role, "/admin") ? user.id : null;
}

export async function createPromoAction(_prev: PromoFormState, formData: FormData): Promise<PromoFormState> {
    const actor = await allowed();
    if (!actor) return { ok: false, message: "Нет доступа" };

    const result = await createPromo({
        code: String(formData.get("code") ?? ""),
        kind: formData.get("kind") === "fixed" ? "fixed" : "percent",
        value: Number(formData.get("value")),
        minSubtotal: Number(formData.get("minSubtotal") || 0),
        firstOrderOnly: formData.get("firstOrderOnly") === "on",
        usageLimit: Number(formData.get("usageLimit") || 0),
        expiresAt: String(formData.get("expiresAt") ?? "").trim() || undefined,
    });

    if (!result.ok) return { ok: false, message: result.error };

    await audit(actor, "Создал промокод", String(formData.get("code") ?? "").toUpperCase());
    revalidatePath("/", "layout");
    return { ok: true, message: "Промокод создан" };
}

export async function togglePromoAction(formData: FormData) {
    const actor = await allowed();
    if (!actor) return;
    await setPromoActive(String(formData.get("code") ?? ""), formData.get("active") === "on");
    await audit(actor, formData.get("active") === "on" ? "Включил промокод" : "Отключил промокод", String(formData.get("code") ?? ""));
    revalidatePath("/", "layout");
}

export async function deletePromoAction(formData: FormData) {
    const actor = await allowed();
    if (!actor) return;
    await deletePromo(String(formData.get("code") ?? ""));
    await audit(actor, "Удалил промокод", String(formData.get("code") ?? ""));
    revalidatePath("/", "layout");
}