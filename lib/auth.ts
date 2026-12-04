// Аутентификация: хеширование паролей и сессия в подписанной cookie.
//
// Пароль: scrypt (встроен в Node.js) с уникальной солью. В базе лежит "соль:хеш",
// сам пароль нигде не хранится.
// Сессия: cookie "link_session" вида "userId.истекает.подпись". Подпись HMAC-SHA256
// с секретом сервера: подделать cookie и войти под чужим id нельзя.
// Cookie httpOnly (недоступна JavaScript в браузере), sameSite=lax, secure в продакшене.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import type { Role } from "./permissions";
import type { User } from "./types";
import { getUserById } from "./users";

export { hashPassword, passwordProblem, verifyPassword } from "./password";

const COOKIE = "link_session";
const MAX_AGE = 60 * 60 * 24 * 7; // неделя

// ===== Сессия =====

function secret(): string {
  // Если AUTH_SECRET не задан, берём хеш строки подключения к базе:
  // она тоже секретная, поэтому сайт работает без лишней настройки.
  const s = process.env.AUTH_SECRET ?? createHash("sha256").update(process.env.DATABASE_URL ?? "dev").digest("hex");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export async function startSession(userId: string): Promise<void> {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `${userId}.${expires}`;
  const store = await cookies();
  store.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}

function readUserId(value: string | undefined): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, signature] = parts;
  const good = Buffer.from(sign(`${userId}.${expires}`));
  const got = Buffer.from(signature);
  if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
  if (Number(expires) < Date.now() / 1000) return null;
  return userId;
}

// Кто сейчас на сайте. Вызывается на каждой странице и в каждом действии,
// поэтому кешируется в рамках запроса.
export const getSession = cache(async (): Promise<{ role: Role; user: User | null }> => {
  const store = await cookies();
  const userId = readUserId(store.get(COOKIE)?.value);
  const user = (await getUserById(userId)) ?? null;
  // Уволенный сотрудник больше не может войти, даже со старой cookie
  if (!user || user.status === "dismissed") return { role: "guest", user: null };
  return { role: user.role, user };
});
