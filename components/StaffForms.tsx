"use client";

import { useActionState } from "react";
import { createEmployee, updateEmployee, type StaffState } from "@/lib/staff-actions";
import type { User } from "@/lib/types";

const initial: StaffState = { ok: false, message: "" };

const ROLES = [
  { value: "cook", label: "Повар" },
  { value: "courier", label: "Курьер" },
  { value: "manager", label: "Менеджер" },
  { value: "admin", label: "Администратор" },
];
const STATUSES = [
  { value: "working", label: "Работает" },
  { value: "vacation", label: "В отпуске" },
  { value: "sick_leave", label: "На больничном" },
  { value: "dismissed", label: "Уволен (вход закрыт)" },
];

export function EmployeeEditForm({ user }: { user: User }) {
  const [state, action, pending] = useActionState(updateEmployee, initial);
  return (
    <form action={action} className="dialog-form">
      <input type="hidden" name="id" value={user.id} />
      <label>
        Роль
        <select className="select" name="role" defaultValue={user.role}>
          {ROLES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Статус
        <select className="select" name="status" defaultValue={user.status ?? "working"}>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {state.message && <p className={state.ok ? "form-ok" : "form-error"}>{state.message}</p>}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Сохраняем…" : "Сохранить"}
      </button>
    </form>
  );
}

export function EmployeeCreateForm() {
  const [state, action, pending] = useActionState(createEmployee, initial);
  return (
    <form action={action} className="dialog-form">
      <label>
        Имя и фамилия
        <input className="input" name="name" required maxLength={60} />
      </label>
      <div className="form-two">
        <label>
          Email
          <input className="input" name="email" type="email" required />
        </label>
        <label>
          Телефон
          <input className="input" name="phone" type="tel" placeholder="+7 701 123 45 67" required />
        </label>
      </div>
      <div className="form-two">
        <label>
          Роль
          <select className="select" name="role" defaultValue="cook">
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Временный пароль
          <input className="input" name="password" type="text" placeholder="От 8 символов, буквы и цифры" required />
        </label>
      </div>
      {state.message && <p className={state.ok ? "form-ok" : "form-error"}>{state.message}</p>}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Добавляем…" : "Добавить сотрудника"}
      </button>
    </form>
  );
}
