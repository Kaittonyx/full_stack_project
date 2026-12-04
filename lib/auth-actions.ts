"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit } from "./audit";
import { endSession, getSession, hashPassword, passwordProblem, startSession, verifyPassword } from "./auth";
import { roleHome } from "./permissions";
import type { Role } from "./permissions";
import { createCustomer, emailTaken, findForLogin, isEmail, normalizePhone } from "./users";

export type AuthState = { error?: string; values?: Record<string, string> };

// Куда вернуть после входа: только адрес внутри сайта (защита от открытого редиректа)
function safeNext(raw: FormDataEntryValue | null, fallback: string): string {
  const next = String(raw ?? "");
  return next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const values = { email };

  if (!isEmail(email) || !password) return { error: "Введите email и пароль", values };

  const row = await findForLogin(email);
  const ok = await verifyPassword(password, row?.passwordHash ?? null);
  // Одинаковый ответ для «нет такого email» и «неверный пароль»: так нельзя узнать, кто зарегистрирован
  if (!row || !ok) return { error: "Неверный email или пароль", values };
  if (row.status === "dismissed") return { error: "Аккаунт отключён. Обратитесь к администратору.", values };

  await startSession(row.id);
  await audit(row.id, "Вход в систему");
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next"), roleHome[row.role as Role]));
}

export async function register(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phoneRaw = String(formData.get("phone") ?? "");
  const password = String(formData.get("password") ?? "");
  const repeat = String(formData.get("repeat") ?? "");
  const values = { name, email, phone: phoneRaw };

  if (name.length < 2 || name.length > 60) return { error: "Укажите имя от 2 до 60 символов", values };
  if (!isEmail(email)) return { error: "Проверьте email, например name@mail.kz", values };
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { error: "Телефон: 11 цифр, например +7 701 123 45 67", values };
  const problem = passwordProblem(password);
  if (problem) return { error: problem, values };
  if (password !== repeat) return { error: "Пароли не совпадают", values };
  if (await emailTaken(email)) return { error: "Аккаунт с таким email уже есть. Войдите.", values };

  const user = await createCustomer({ name, email, phone, passwordHash: await hashPassword(password) });
  await startSession(user.id);
  await audit(user.id, "Регистрация", email);
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next"), "/catalog?welcome=1"));
}

export async function logout(): Promise<void> {
  const { user } = await getSession();
  await endSession();
  if (user) await audit(user.id, "Выход из системы");
  revalidatePath("/", "layout");
  redirect("/");
}
