"use client";

import { useActionState } from "react";
import { addLeave, cancelLeave, createEmployee, updateEmployee, type StaffState } from "@/lib/staff-actions";
import { fmtDate, LEAVE_KIND_LABELS, LEAVE_KINDS, type StaffLeave } from "@/lib/leave-types";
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
      <p className="small muted">
        Ручная смена статуса главнее расписания: идущий отпуск или больничный завершится досрочно, а при увольнении
        все запланированные периоды отменятся.
      </p>
      {state.message && <p className={state.ok ? "form-ok" : "form-error"}>{state.message}</p>}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Сохраняем…" : "Сохранить"}
      </button>
    </form>
  );
}

export function EmployeeLeaveForm({ user, leaves, today }: { user: User; leaves: StaffLeave[]; today: string }) {
  const [state, action, pending] = useActionState(addLeave, initial);
  return (
    <div className="dialog-form">
      {leaves.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <strong>Запланировано</strong>
          {leaves.map((l) => (
            <form key={l.id} action={cancelLeave} className="row-between">
              <input type="hidden" name="id" value={l.id} />
              <span>
                {LEAVE_KIND_LABELS[l.kind]}: {fmtDate(l.startDate)} — {fmtDate(l.endDate)}
                {l.state === "active" && (
                  <span className="badge badge-orange" style={{ marginLeft: 8 }}>
                    идёт сейчас
                  </span>
                )}
                {l.note && <span className="small muted"> · {l.note}</span>}
              </span>
              <button type="submit" className="btn btn-ghost btn-sm">
                {l.state === "active" ? "Завершить досрочно" : "Отменить"}
              </button>
            </form>
          ))}
        </div>
      )}

      <form action={action} className="dialog-form">
        <input type="hidden" name="id" value={user.id} />
        <strong>Новый период</strong>
        <label>
          Тип
          <select className="select" name="kind" defaultValue="sick_leave">
            {LEAVE_KINDS.map((k) => (
              <option key={k} value={k}>
                {LEAVE_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <div className="form-two">
          <label>
            Первый день
            <input className="input" type="date" name="from" defaultValue={today} required />
          </label>
          <label>
            Последний день
            <input className="input" type="date" name="to" defaultValue={today} min={today} required />
          </label>
        </div>
        <label>
          Комментарий (необязательно)
          <input className="input" name="note" maxLength={100} />
        </label>
        <p className="small muted">
          Статус сменится сам в первый день периода, а на следующий день после последнего дня сотрудник снова станет
          «Работает».
        </p>
        {state.message && <p className={state.ok ? "form-ok" : "form-error"}>{state.message}</p>}
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Сохраняем…" : "Добавить период"}
        </button>
      </form>
    </div>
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
