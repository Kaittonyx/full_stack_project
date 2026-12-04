// Пользователи живут в таблице User (PostgreSQL).
// Здесь только чтение и запись, проверка прав — в действиях (actions).

import { cache } from "react";
import { prisma } from "./prisma";
import { syncStaffStatuses } from "./staff-leaves";
import type { Role } from "./permissions";
import type { Address, EmployeeStatus, User } from "./types";

type Row = Awaited<ReturnType<typeof prisma.user.findMany>>[number];

export const STAFF_ROLES: Exclude<Role, "guest" | "customer">[] = ["cook", "courier", "manager", "admin"];

function toUser(row: Row): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role as User["role"],
    status: row.status as EmployeeStatus,
    addresses: Array.isArray(row.addresses) ? (row.addresses as unknown as Address[]) : [],
    createdAt: row.createdAt.toISOString(),
  };
}

// cache() из React: в рамках одного запроса страницы база читается один раз,
// сколько бы компонентов ни спросили список пользователей.
export const getUsers = cache(async (): Promise<User[]> => {
  // Сначала применяем запланированные отпуска и больничные, чтобы статусы были актуальны
  await syncStaffStatuses();
  const rows = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  return rows.map(toUser);
});

export const getUserMap = cache(async (): Promise<Map<string, User>> => {
  return new Map((await getUsers()).map((u) => [u.id, u]));
});

export async function getUserById(id: string | null | undefined): Promise<User | undefined> {
  if (!id) return undefined;
  return (await getUserMap()).get(id);
}

export async function getCouriers(): Promise<User[]> {
  return (await getUsers()).filter((u) => u.role === "courier" && u.status !== "dismissed");
}

// Только для входа: вместе с хешем пароля. Наружу хеш не отдаём.
export async function findForLogin(email: string) {
  return prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
}

export async function emailTaken(email: string, exceptId?: string): Promise<boolean> {
  const row = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  return Boolean(row && row.id !== exceptId);
}

export async function createCustomer(input: {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
}): Promise<User> {
  const row = await prisma.user.create({
    data: {
      id: `u-${crypto.randomUUID()}`,
      name: input.name,
      email: input.email.trim().toLowerCase(),
      phone: input.phone,
      role: "customer",
      passwordHash: input.passwordHash,
    },
  });
  return toUser(row);
}

export async function createStaff(input: {
  name: string;
  email: string;
  phone: string;
  role: User["role"];
  passwordHash: string;
}): Promise<User> {
  const row = await prisma.user.create({
    data: {
      id: `u-${crypto.randomUUID()}`,
      name: input.name,
      email: input.email.trim().toLowerCase(),
      phone: input.phone,
      role: input.role,
      passwordHash: input.passwordHash,
    },
  });
  return toUser(row);
}

export async function updateContacts(userId: string, email: string, phone: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { email, phone } });
}

export async function updateAddresses(userId: string, addresses: Address[]): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { addresses: addresses as object[] } });
}

export async function updateStaff(
  userId: string,
  data: { role?: User["role"]; status?: EmployeeStatus },
): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data });
}

export async function updatePassword(userId: string, passwordHash: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
}

export function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 100;
}

// Любой ввод (8 701..., +7(701)..., 701...) приводим к виду +7 701 123 45 67
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.length === 10) d = `7${d}`;
  if (d.length !== 11) return null;
  if (d[0] === "8") d = `7${d.slice(1)}`;
  if (d[0] !== "7") return null;
  return `+7 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9, 11)}`;
}
