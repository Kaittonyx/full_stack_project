"use client";

import { useActionState } from "react";
import { saveTier, type LoyaltyState } from "@/lib/loyalty-actions";
import type { Tier } from "@/lib/loyalty";

const initial: LoyaltyState = { ok: false, message: "" };

// Форма админа: пороги и привилегии одного уровня
export function TierForm({ tier }: { tier: Tier }) {
  const [state, action, pending] = useActionState(saveTier, initial);
  const isBase = tier.sort === 0;
  return (
    <form action={action} className="dialog-form">
      <input type="hidden" name="id" value={tier.id} />
      <label>
        Название
        <input className="input" name="name" defaultValue={tier.name} required maxLength={20} />
      </label>
      <label>
        Доставленных заказов, от
        <input className="input" name="minOrders" type="number" min={0} defaultValue={tier.minOrders} readOnly={isBase} />
      </label>
      <label>
        Потрачено, ₸, от (0 — не учитывать)
        <input className="input" name="minSpent" type="number" min={0} step={1000} defaultValue={tier.minSpent} readOnly={isBase} />
      </label>
      {isBase && <p className="small muted">Начальный уровень получают все клиенты, поэтому пороги у него нулевые.</p>}
      <label>
        Скидка на заказ, %
        <input className="input" name="discountPercent" type="number" min={0} max={30} defaultValue={tier.discountPercent} />
      </label>
      <label className="check">
        <input type="checkbox" name="freeDelivery" defaultChecked={tier.freeDelivery} />
        Бесплатная доставка
      </label>
      <label className="check">
        <input type="checkbox" name="priority" defaultChecked={tier.priority} />
        Приоритет на кухне и в доставке
      </label>
      <label>
        Дополнительный бонус (текст для клиента)
        <input className="input" name="perks" defaultValue={tier.perks} maxLength={120} placeholder="Например: десерт в подарок" />
      </label>
      {state.message && <p className={state.ok ? "form-ok" : "form-error"}>{state.message}</p>}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Сохраняем…" : "Сохранить"}
      </button>
    </form>
  );
}

// Выбор уровня клиента в таблице админа: сохраняется сразу при выборе
export function CustomerTierSelect({
  userId,
  value,
  tiers,
  action,
}: {
  userId: string;
  value: string;
  tiers: { id: string; name: string }[];
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      <select
        className="select select-sm"
        name="tier"
        defaultValue={value}
        aria-label="Уровень клиента"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        <option value="auto">Автоматически</option>
        {tiers.map((t) => (
          <option key={t.id} value={t.id}>
            Вручную: {t.name}
          </option>
        ))}
      </select>
    </form>
  );
}
