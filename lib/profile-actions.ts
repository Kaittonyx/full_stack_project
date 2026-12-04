"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { getSession, hashPassword, passwordProblem, verifyPassword } from "@/lib/auth";
import { emailTaken, findForLogin, isEmail, normalizePhone, updateAddresses, updateContacts as saveContacts, updatePassword } from "@/lib/users";

export type FormState = { ok: boolean; message: string };

export async function updateContacts(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await getSession();
  if (!user) return { ok: false, message: "Войдите в аккаунт" };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));

  if (!isEmail(email)) return { ok: false, message: "Проверьте email, например name@mail.kz" };
  if (!phone) return { ok: false, message: "Телефон: 11 цифр, например +7 701 123 45 67" };
  if (await emailTaken(email, user.id)) return { ok: false, message: "Этот email уже занят другим аккаунтом" };

  await saveContacts(user.id, email, phone);
  await audit(user.id, "Изменил контакты", email);
  revalidatePath("/", "layout");
  return { ok: true, message: "Контакты сохранены" };
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await getSession();
  if (!user) return { ok: false, message: "Войдите в аккаунт" };

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const row = await findForLogin(user.email);
  if (!row || !(await verifyPassword(current, row.passwordHash))) {
    return { ok: false, message: "Текущий пароль указан неверно" };
  }
  const problem = passwordProblem(next);
  if (problem) return { ok: false, message: problem };

  await updatePassword(user.id, await hashPassword(next));
  await audit(user.id, "Сменил пароль");
  return { ok: true, message: "Пароль изменён" };
}

export async function saveAddress(_prev: FormState, formData: FormData): Promise<FormState> {
  const { role, user } = await getSession();
  if (!user || role !== "customer") return { ok: false, message: "Нет доступа" };

  const label = String(formData.get("label") ?? "").trim().slice(0, 30);
  const line = String(formData.get("line") ?? "").trim().slice(0, 150);
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 150);
  const id = String(formData.get("id") ?? "");

  if (!label) return { ok: false, message: "Укажите название, например «Дом»" };
  if (line.length < 5) return { ok: false, message: "Укажите адрес полностью: улица, дом, квартира" };

  const list = user.addresses ?? [];
  if (!id && list.length >= 5) return { ok: false, message: "Можно сохранить не больше 5 адресов" };

  const next = id
    ? list.map((a) => (a.id === id ? { ...a, label, line, comment } : a))
    : [...list, { id: `a-${Date.now()}`, label, line, comment }];

  await updateAddresses(user.id, next);
  await audit(user.id, id ? "Изменил адрес" : "Добавил адрес", `${label}: ${line}`);
  revalidatePath("/", "layout");
  return { ok: true, message: "Адрес сохранён" };
}

export async function deleteAddress(formData: FormData) {
  const { role, user } = await getSession();
  if (!user || role !== "customer") return;

  const id = String(formData.get("id") ?? "");
  await updateAddresses(user.id, (user.addresses ?? []).filter((a) => a.id !== id));
  const removed = (user.addresses ?? []).find((a) => a.id === id);
  await audit(user.id, "Удалил адрес", removed ? `${removed.label}: ${removed.line}` : "");
  revalidatePath("/", "layout");
}
