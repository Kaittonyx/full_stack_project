"use server";

import { revalidatePath } from "next/cache";
import { todayKey } from "./analytics";
import { audit } from "./audit";
import { getSession, hashPassword, passwordProblem } from "./auth";
import {
  addDaysKey,
  daysBetween,
  fmtDate,
  isDateKey,
  LEAVE_KIND_LABELS,
  LEAVE_KINDS,
  overlaps,
  type LeaveKind,
} from "./leave-types";
import { canAccess, roleLabels } from "./permissions";
import { closeLeaves, createLeave, deleteLeave, findLeave, getOpenLeaves, syncStaffStatuses } from "./staff-leaves";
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

  // Ручная смена статуса главнее расписания:
  // увольнение закрывает все периоды, любая другая смена завершает идущий период досрочно
  if (status === "dismissed") await closeLeaves(id, ["scheduled", "active"]);
  else if ((target.status ?? "working") !== status) await closeLeaves(id, ["active"]);

  const changes = [
    target.role !== role ? `роль: ${roleLabels[target.role]} → ${roleLabels[role]}` : "",
    target.status !== status ? `статус: ${target.status ?? "working"} → ${status}` : "",
  ].filter(Boolean);
  if (changes.length) await audit(admin.id, "Изменил сотрудника", `${target.name}: ${changes.join(", ")}`);
  revalidatePath("/", "layout");
  return { ok: true, message: "Сохранено" };
}

// ===== Периоды отсутствия (отпуск, больничный) =====

export async function addLeave(_prev: StaffState, formData: FormData): Promise<StaffState> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "Нет доступа" };

  const id = String(formData.get("id") ?? "");
  const kind = String(formData.get("kind") ?? "") as LeaveKind;
  const from = String(formData.get("from") ?? "");
  const to = String(formData.get("to") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 100);
  const target = await getUserById(id);

  if (!target || target.role === "customer") return { ok: false, message: "Сотрудник не найден" };
  if (target.status === "dismissed") return { ok: false, message: "Сотрудник уволен, период добавить нельзя" };
  if (target.id === admin.id) return { ok: false, message: "Нельзя оформить период отсутствия самому себе" };
  if (!LEAVE_KINDS.includes(kind)) return { ok: false, message: "Выберите тип: отпуск или больничный" };
  if (!isDateKey(from) || !isDateKey(to)) return { ok: false, message: "Укажите даты начала и окончания" };
  if (from > to) return { ok: false, message: "Дата окончания раньше даты начала" };

  const today = todayKey();
  if (to < today) return { ok: false, message: "Этот период уже закончился" };
  if (from < addDaysKey(today, -30)) return { ok: false, message: "Начало не может быть раньше чем 30 дней назад" };
  if (daysBetween(from, to) > 365) return { ok: false, message: "Период не может быть длиннее года" };

  const open = (await getOpenLeaves()).get(id) ?? [];
  const clash = open.find((l) => overlaps(from, to, l.startDate, l.endDate));
  if (clash) {
    return {
      ok: false,
      message: `Пересекается с периодом: ${LEAVE_KIND_LABELS[clash.kind].toLowerCase()} ${fmtDate(clash.startDate)} — ${fmtDate(clash.endDate)}`,
    };
  }

  await createLeave({ userId: id, kind, startDate: from, endDate: to, note, createdBy: admin.id });
  await audit(
    admin.id,
    "Запланировал период отсутствия",
    `${target.name}: ${LEAVE_KIND_LABELS[kind].toLowerCase()} ${fmtDate(from)} — ${fmtDate(to)}`,
  );
  // Если период начинается сегодня (или уже идёт), статус нужно сменить сразу, а не при следующем заходе
  await syncStaffStatuses();
  revalidatePath("/", "layout");
  return { ok: true, message: "Период добавлен" };
}

// Отмена запланированного периода или досрочное завершение идущего
export async function cancelLeave(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (!admin) return;

  const leave = await findLeave(String(formData.get("id") ?? ""));
  if (!leave) return;
  const target = await getUserById(leave.userId);

  if (leave.state === "active" && target && target.status === leave.kind) {
    await updateStaff(leave.userId, { status: "working" });
    await audit(
      admin.id,
      "Завершил период досрочно",
      `${target.name}: ${LEAVE_KIND_LABELS[leave.kind].toLowerCase()} ${fmtDate(leave.startDate)} — ${fmtDate(leave.endDate)}, статус → Работает`,
    );
  } else if (target) {
    await audit(
      admin.id,
      "Отменил период отсутствия",
      `${target.name}: ${LEAVE_KIND_LABELS[leave.kind].toLowerCase()} ${fmtDate(leave.startDate)} — ${fmtDate(leave.endDate)}`,
    );
  }
  await deleteLeave(leave.id);
  revalidatePath("/", "layout");
}
