// Хеширование паролей: scrypt (встроен в Node.js) с уникальной солью на каждый пароль.
// В базе хранится "соль:хеш", сам пароль нигде не сохраняется.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (pwd: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored || !stored.includes(":")) return false;
  const [saltHex, hashHex] = stored.split(":");
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length);
  // Сравнение за постоянное время, чтобы по скорости ответа нельзя было угадывать
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Требования к паролю: от 8 символов, есть буква и цифра
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Пароль должен быть не короче 8 символов";
  if (password.length > 72) return "Пароль слишком длинный";
  if (!/[a-zA-Zа-яА-Я]/.test(password) || !/\d/.test(password)) {
    return "В пароле нужны и буквы, и цифры";
  }
  return null;
}

