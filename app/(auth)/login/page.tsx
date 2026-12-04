import Link from "next/link";
import { redirect } from "next/navigation";
import { Pizza } from "lucide-react";
import { LoginForm } from "@/components/AuthForms";
import { getSession } from "@/lib/auth";
import { DEMO_EMAILS, DEMO_PASSWORD, showDemoAccounts } from "@/lib/demo";
import { roleHome, roleLabels } from "@/lib/permissions";
import { getUsers } from "@/lib/users";

export const metadata = { title: "Вход" };

type SearchParams = Promise<{ next?: string }>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const { role, user } = await getSession();
  if (user) redirect(roleHome[role]);

  const { next } = await searchParams;
  const users = await getUsers();
  const demo = showDemoAccounts()
    ? DEMO_EMAILS.flatMap((email) => {
        const u = users.find((x) => x.email === email);
        return u ? [{ email: u.email, role: roleLabels[u.role], name: u.name }] : [];
      })
    : [];

  return (
    <div className="container auth-wrap">
      <div className="card auth-card stack">
        <div className="auth-head">
          <span className="auth-logo">
            <Pizza size={28} />
          </span>
          <h1>Вход в LINK Pizza</h1>
          <p className="muted">Рады видеть снова! Войдите, чтобы оформить заказ.</p>
        </div>
        <LoginForm next={next} demo={demo} password={DEMO_PASSWORD} />
        <p className="small muted">
          Нет аккаунта?{" "}
          <Link href={next ? `/register?next=${encodeURIComponent(next)}` : "/register"} className="link">
            Зарегистрироваться
          </Link>
        </p>
      </div>
    </div>
  );
}
