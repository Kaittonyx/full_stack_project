import { redirect } from "next/navigation";
import { Gift } from "lucide-react";
import { RegisterForm } from "@/components/AuthForms";
import { getSession } from "@/lib/auth";
import { roleHome } from "@/lib/permissions";

export const metadata = { title: "Регистрация" };

type SearchParams = Promise<{ next?: string }>;

export default async function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  const { role, user } = await getSession();
  if (user) redirect(roleHome[role]);
  const { next } = await searchParams;

  return (
    <div className="container auth-wrap">
      <div className="card auth-card stack">
        <div className="auth-head">
          <span className="auth-logo">
            <Gift size={28} />
          </span>
          <h1>Регистрация</h1>
          <p className="muted">
            Создайте аккаунт и получите <strong>−10%</strong> на первый заказ по промокоду <code>WELCOME10</code>.
          </p>
        </div>
        <RegisterForm next={next} />
      </div>
    </div>
  );
}
