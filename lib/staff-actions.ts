"use server";

import { revalidatePath } from "next/cache";
import { audit } from "./audit";
import { getSession, hashPassword, passwordProblem } from "./auth";
import { canAccess, roleLabels } from "./permissions";
import type { EmployeeStatus, User } from "./types";
import { createStaff, emailTaken, getUserById, isEmail, normalizePhone, STAFF_ROLES, updateStaff } from "./users";

export type StaffState = { ok: boolean; message: string };

const STATUSES: EmployeeStatus[] = ["working", "vacation", "sick_leave", "dismissed"];

// Управлять сотрудниками может только администратор (ТЗ 2.2, матрица доступа)
async function requireAdmin() {
  const { role, user } = await getSession();
  return user && canAccess(role, "/admin/staff") ? user : null;
}

export async function createEmployee(_prev: StaffState, formData: FormData): Promise<StaffState> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "Нет доступа" };

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const role = String(formData.get("role") ?? "") as User["role"];
  const password = String(formData.get("password") ?? "");

  if (name.length < 2) return { ok: false, message: "Укажите имя" };
  if (!isEmail(email)) return { ok: false, message: "Проверьте email" };
  if (!phone) return { ok: false, message: "Телефон: 11 цифр, например +7 701 123 45 67" };
  if (!STAFF_ROLES.includes(role as (typeof STAFF_ROLES)[number])) return { ok: false, message: "Выберите роль" };
  const problem = passwordProblem(password);
  if (problem) return { ok: false, message: problem };
  if (await emailTaken(email)) return { ok: false, message: "Такой email уже зарегистрирован" };

  const user = await createStaff({ name, email, phone, role, passwordHash: await hashPassword(password) });
  await audit(admin.id, "Добавил сотрудника", `${user.name} (${roleLabels[role]})`);
  revalidatePath("/", "layout");
  return { ok: true, message: "Сотрудник добавлен" };
}

export async function updateEmployee(_prev: StaffState, formData: FormData): Promise<StaffState> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "Нет доступа" };

  const id = String(formData.get("id") ?? "");
  const role = String(formData.get("role") ?? "") as User["role"];
  const status = String(formData.get("status") ?? "") as EmployeeStatus;
  const target = await getUserById(id);

  if (!target || target.role === "customer") return { ok: false, message: "Сотрудник не найден" };
  if (!STAFF_ROLES.includes(role as (typeof STAFF_ROLES)[number])) return { ok: false, message: "Неверная роль" };
  if (!STATUSES.includes(status)) return { ok: false, message: "Неверный статус" };
  // Нельзя случайно лишить прав самого себя и остаться без администратора
  if (target.id === admin.id && (role !== "admin" || status !== "working")) {
    return { ok: false, message: "Нельзя снять права администратора или уволить самого себя" };
  }

  await updateStaff(id, { role, status });
  const changes = [
    target.role !== role ? `роль: ${roleLabels[target.role]} → ${roleLabels[role]}` : "",
    target.status !== status ? `статус: ${target.status ?? "working"} → ${status}` : "",
  ].filter(Boolean);
  if (changes.length) await audit(admin.id, "Изменил сотрудника", `${target.name}: ${changes.join(", ")}`);
  revalidatePath("/", "layout");
  return { ok: true, message: "Сохранено" };
}
