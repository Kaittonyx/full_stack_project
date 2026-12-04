import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

// Одно подключение на весь сервер. В режиме разработки Next.js перезагружает модули,
// поэтому клиент кладём в globalThis, чтобы не плодить соединения.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error("Не задана переменная DATABASE_URL (строка подключения к PostgreSQL)");
  }

  // Облачные базы (Supabase) требуют SSL. Параметр sslmode из строки убираем
  // и задаём SSL сами: иначе драйвер pg строго проверяет сертификат и падает.
  const url = new URL(raw);
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  url.searchParams.delete("sslmode");
  url.searchParams.delete("pgbouncer");

  const adapter = new PrismaPg({
    connectionString: url.toString(),
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
    max: 5, // на Vercel много маленьких серверов, каждому хватит пяти соединений
  });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
