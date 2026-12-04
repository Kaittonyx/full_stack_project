"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { Eye, EyeOff, LogIn, UserPlus } from "lucide-react";
import { login, register, type AuthState } from "@/lib/auth-actions";

const initial: AuthState = {};

function PasswordInput({ name, placeholder, autoComplete }: { name: string; placeholder: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pwd">
      <input
        id={name}
        className="input"
        name={name}
        type={show ? "text" : "password"}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required
        maxLength={72}
      />
      <button
        type="button"
        className="pwd-toggle"
        onClick={() => setShow(!show)}
        aria-label={show ? "Скрыть пароль" : "Показать пароль"}
      >
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export type DemoAccount = { email: string; role: string; name: string };

export function LoginForm({ next, demo, password }: { next?: string; demo: DemoAccount[]; password: string }) {
  const [state, action, pending] = useActionState(login, initial);
  const form = useRef<HTMLFormElement>(null);

  // Демо-доступ: подставляет логин и пароль тестового аккаунта и отправляет форму.
  // Вход всё равно идёт через проверку пароля на сервере.
  function fillDemo(email: string) {
    const f = form.current;
    if (!f) return;
    (f.elements.namedItem("email") as HTMLInputElement).value = email;
    (f.elements.namedItem("password") as HTMLInputElement).value = password;
    f.requestSubmit();
  }

  return (
    <>
      <form ref={form} action={action} className="stack" noValidate>
        {next && <input type="hidden" name="next" value={next} />}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            className="input"
            name="email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            defaultValue={state.values?.email}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Пароль</label>
          <PasswordInput name="password" placeholder="••••••••" autoComplete="current-password" />
        </div>
        {state.error && (
          <p className="form-error" role="alert">
            {state.error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
          <LogIn size={18} />
          {pending ? "Входим…" : "Войти"}
        </button>
      </form>

      {demo.length > 0 && (
        <div className="demo-accounts">
          <div className="row-between">
            <strong>Тестовые аккаунты</strong>
            <span className="muted small">пароль {password}</span>
          </div>
          <div className="demo-grid">
            {demo.map((d) => (
              <button key={d.email} type="button" className="demo-chip" onClick={() => fillDemo(d.email)} disabled={pending}>
                <span className="demo-role">{d.role}</span>
                <span className="muted small">{d.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export function RegisterForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(register, initial);
  const v = state.values ?? {};

  return (
    <form action={action} className="stack" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <div className="field">
        <label htmlFor="name">Имя</label>
        <input id="name" className="input" name="name" placeholder="Как к вам обращаться" autoComplete="name" defaultValue={v.name} required maxLength={60} />
      </div>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" className="input" name="email" type="email" placeholder="you@example.com" autoComplete="email" defaultValue={v.email} required />
      </div>
      <div className="field">
        <label htmlFor="phone">Телефон</label>
        <input id="phone" className="input" name="phone" type="tel" placeholder="+7 701 123 45 67" autoComplete="tel" defaultValue={v.phone} required />
      </div>
      <div className="field">
        <label htmlFor="password">Пароль</label>
        <PasswordInput name="password" placeholder="От 8 символов, буквы и цифры" autoComplete="new-password" />
      </div>
      <div className="field">
        <label htmlFor="repeat">Повторите пароль</label>
        <PasswordInput name="repeat" placeholder="Ещё раз" autoComplete="new-password" />
      </div>
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-block" disabled={pending}>
        <UserPlus size={18} />
        {pending ? "Создаём аккаунт…" : "Создать аккаунт"}
      </button>
      <p className="small muted">
        Уже есть аккаунт?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="link">
          Войти
        </Link>
      </p>
    </form>
  );
}
