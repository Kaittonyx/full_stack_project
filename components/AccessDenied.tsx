import Link from "next/link";
import { Lock, LogIn } from "lucide-react";
import { getSession } from "@/lib/auth";
import { roleHome, roleLabels, type Role } from "@/lib/permissions";
import LoginBackLink from "./LoginBackLink";

// Показывается, когда у пользователя нет прав на раздел. Проверка прав идёт на сервере
// (lib/permissions.ts + проверки в каждом серверном действии), а не только в интерфейсе.
export default async function AccessDenied({ allowed }: { allowed: Role[] }) {
  const { role, user } = await getSession();

  return (
    <div className="container section">
      <div className="card lock">
        <Lock size={56} className="lock-icon" />
        {user ? (
          <>
            <h2>Нет доступа</h2>
            <p className="muted">
              Раздел доступен ролям: {allowed.map((r) => roleLabels[r]).join(", ")}. Вы вошли как{" "}
              {roleLabels[role].toLowerCase()}.
            </p>
            <Link href={roleHome[role]} className="btn btn-primary">
              Вернуться в свой раздел
            </Link>
          </>
        ) : (
          <>
            <h2>Нужно войти</h2>
            <p className="muted">Войдите в аккаунт, чтобы открыть этот раздел.</p>
            <LoginBackLink>
              <LogIn size={18} />
              Войти
            </LoginBackLink>
          </>
        )}
      </div>
    </div>
  );
}
