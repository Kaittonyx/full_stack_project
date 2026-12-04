import { Pencil } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import ListFilters from "@/components/ListFilters";
import { CustomerTierSelect, TierForm } from "@/components/LoyaltyForms";
import ModalButton from "@/components/ModalButton";
import TierBadge from "@/components/TierBadge";
import { getSession } from "@/lib/auth";
import { formatPrice } from "@/lib/labels";
import { getCustomersLoyalty, getTiers, tierBenefits } from "@/lib/loyalty";
import { setCustomerTier } from "@/lib/loyalty-actions";
import { getOrders } from "@/lib/orders";
import { canAccess, routeRoles } from "@/lib/permissions";
import { plural } from "@/lib/plural";

export const metadata = { title: "Лояльность" };

export default async function AdminLoyaltyPage() {
  const { role } = await getSession();
  if (!canAccess(role, "/admin/loyalty")) {
    return <AccessDenied allowed={routeRoles["/admin/loyalty"]} />;
  }

  const [tiers, orders] = await Promise.all([getTiers(), getOrders()]);
  const customers = (await getCustomersLoyalty(orders)).toSorted(
    (a, b) => b.loyalty.tier.sort - a.loyalty.tier.sort || b.loyalty.stats.orders - a.loyalty.stats.orders,
  );

  // Сколько стоила программа: сумма скидок по заказам, где скидка пришла от уровня.
  // Если у заказа был уровень со скидкой и скидка не нулевая, считаем её скидкой лояльности.
  const discountTier = new Set(tiers.filter((t) => t.discountPercent > 0).map((t) => t.id));
  const loyaltyOrders = orders.filter((o) => o.status !== "CANCELLED" && o.loyaltyTier && discountTier.has(o.loyaltyTier));
  const loyaltyDiscounts = loyaltyOrders.reduce((s, o) => s + o.discount, 0);
  const priorityOrders = orders.filter((o) => o.priority && o.status !== "CANCELLED").length;
  // Выручка от постоянных клиентов: всё, что потратили клиенты уровня Silver и выше
  const loyalRevenue = customers
    .filter((c) => c.loyalty.tier.sort > 0)
    .reduce((s, c) => s + c.loyalty.stats.spent, 0);

  return (
    <>
      <div className="page-head">
        <h1>Программа лояльности</h1>
        <p className="muted">
          Уровни считаются по доставленным заказам. Здесь можно изменить условия и привилегии уровней или назначить
          уровень клиенту вручную.
        </p>
      </div>

      <div className="stat-tiles loyalty-admin-tiles">
        {tiers.map((t) => {
          const n = customers.filter((c) => c.loyalty.tier.id === t.id).length;
          return (
            <div key={t.id} className="stat-tile">
              <TierBadge tier={t} />
              <strong>{n}</strong>
              <span className="muted small">{plural(n, "клиент", "клиента", "клиентов")}</span>
            </div>
          );
        })}
        <div className="stat-tile">
          <span className="muted small">Выручка постоянных клиентов</span>
          <strong>{formatPrice(loyalRevenue)}</strong>
        </div>
        <div className="stat-tile">
          <span className="muted small">Скидки по уровням</span>
          <strong>{formatPrice(loyaltyDiscounts)}</strong>
          <span className="muted small">
            {priorityOrders} {plural(priorityOrders, "приоритетный заказ", "приоритетных заказа", "приоритетных заказов")}
          </span>
        </div>
      </div>

      <div className="section-head">
        <h2>Уровни</h2>
      </div>
      <div className="tier-grid">
        {tiers.map((t) => (
          <article key={t.id} className="card tier-card">
            <div className="row-between">
              <TierBadge tier={t} />
              <ModalButton
                label={<Pencil size={14} />}
                title={`Уровень ${t.name}`}
                className="icon-btn"
                resetKey={`${t.name}|${t.minOrders}|${t.minSpent}|${t.discountPercent}|${t.freeDelivery}|${t.priority}|${t.perks}`}
              >
                <TierForm tier={t} />
              </ModalButton>
            </div>
            <p className="small muted">
              {t.minOrders === 0 && t.minSpent === 0
                ? "Все клиенты"
                : [
                    t.minOrders > 0 && `от ${t.minOrders} ${plural(t.minOrders, "заказа", "заказов", "заказов")}`,
                    t.minSpent > 0 && `от ${formatPrice(t.minSpent)}`,
                  ]
                    .filter(Boolean)
                    .join(" и ")}
            </p>
            <ul className="tier-perks">
              {tierBenefits(t).map((b) => (
                <li key={b}>{b}</li>
              ))}
              {tierBenefits(t).length === 0 && <li className="muted">Без привилегий</li>}
            </ul>
          </article>
        ))}
      </div>

      <div className="section-head" style={{ marginTop: 28 }}>
        <h2>Клиенты</h2>
      </div>
      <ListFilters
        options={tiers.map((t) => ({ value: t.id, label: t.name }))}
        searchPlaceholder="Поиск по имени или email"
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Клиент</th>
                <th>Уровень</th>
                <th className="right">Доставлено</th>
                <th className="right">Потрачено</th>
                <th>До следующего</th>
                <th>Назначение</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} data-filter-item data-filter={c.loyalty.tier.id} data-search={`${c.name} ${c.email}`}>
                  <td>
                    <strong>{c.name}</strong>
                    <div className="small muted">{c.email}</div>
                  </td>
                  <td>
                    <span className="icon-row">
                      <TierBadge tier={c.loyalty.tier} />
                      {c.loyalty.manual && <span className="badge badge-purple">вручную</span>}
                    </span>
                  </td>
                  <td className="right">{c.loyalty.stats.orders}</td>
                  <td className="right">{formatPrice(c.loyalty.stats.spent)}</td>
                  <td style={{ minWidth: 160 }}>
                    {c.loyalty.next ? (
                      <>
                        <div className="progress progress-sm">
                          <span style={{ width: `${c.loyalty.progress}%` }} />
                        </div>
                        <span className="small muted">
                          {c.loyalty.next.name}: {c.loyalty.progress}%
                        </span>
                      </>
                    ) : (
                      <span className="small muted">максимум</span>
                    )}
                  </td>
                  <td>
                    <CustomerTierSelect
                      userId={c.id}
                      value={c.overrideId ?? "auto"}
                      tiers={tiers}
                      action={setCustomerTier}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ListFilters>
    </>
  );
}
