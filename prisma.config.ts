import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Пустая строка не мешает `prisma generate` при сборке; для db push и сайта нужна настоящая строка
    url: process.env.DATABASE_URL ?? "",
  },
});
