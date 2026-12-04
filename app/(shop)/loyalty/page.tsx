import Link from "next/link";
import { Check, Lock, ShieldCheck } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import TierBadge from "@/components/TierBadge";
import { getSession } from "@/lib/auth";
import { formatPrice } from "@/lib/labels";
import { getLoyalty, getTiers, reached, tierBenefits, type Tier } from "@/lib/loyalty";
import { canAccess, routeRoles } from "@/lib/permissions";
import { plural } from "@/lib/plural";

export const metadata = { title: "Мой уровень" };

// Условие уровня словами: «от 50 заказов и 200 000 ₸»
function condition(t: Tier): string {
  if (t.minOrders === 0 && t.minSpent === 0) return "Сразу после регистрации";
  const parts: string[] = [];
  if (t.minOrders > 0) parts.push(`${t.minOrders} ${plural(t.minOrders, "заказ", "заказа", "заказов")}`);
  if (t.minSpent > 0) parts.push(formatPrice(t.minSpent));
  return `От ${parts.join(" и ")}`;
}

export default async function LoyaltyPage() {
  const { role, user } = await getSession();
  if (!user || !canAccess(role, "/loyalty")) {
    return <AccessDenied allowed={routeRoles["/loyalty"]} />;
  }

  const [loyalty, tiers] = await Promise.all([getLoyalty(user.id), getTiers()]);
  const { tier, next, stats } = loyalty;

  // Что осталось до следующего уровня
  const left: string[] = [];
  if (next && loyalty.ordersLeft > 0) {
    left.push(`${loyalty.ordersLeft} ${plural(loyalty.ordersLeft, "заказ", "заказа", "заказов")}`);
  }
  if (next && loyalty.spentLeft > 0) left.push(formatPrice(loyalty.spentLeft));

  return (
    <div className="container section">
      <div className="page-head">
        <h1>Программа лояльности</h1>
        <p className="muted">Чем чаще вы заказываете, тем больше получаете.</p>
      </div>

      <section className={`card loyalty-hero tier-bg-${tier.id}`}>
        <div className="loyalty-hero-main">
          <span className="muted small">Ваш уровень</span>
          <TierBadge tier={tier} size="lg" />
          {loyalty.manual && (
            <span className="small icon-row">
              <ShieldCheck size={15} />
              Уровень назначен администратором
            </span>
          )}
        </div>

        <div className="loyalty-stats">
          <div>
            <strong>{stats.orders}</strong>
            <span className="muted small">{plural(stats.orders, "заказ доставлен", "заказа доставлено", "заказов доставлено")}</span>
          </div>
          <div>
            <strong>{formatPrice(stats.spent)}</strong>
            <span className="muted small">потрачено</span>
          </div>
        </div>

        <div className="loyalty-progress">
          {next ? (
            <>
              <div className="row-between small">
                <span>
                  До уровня <strong>{next.name}</strong>: {left.length ? `ещё ${left.join(" и ")}` : "условия выполнены"}
                </span>
                <span className="muted">{loyalty.progress}%</span>
              </div>
              <div className="progress" role="progressbar" aria-valuenow={loyalty.progress} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${loyalty.progress}%` }} />
              </div>
            </>
          ) : (
            <p className="small">
              <strong>Это максимальный уровень.</strong> Спасибо, что вы с нами!
            </p>
          )}
        </div>
      </section>

      <h2 className="loyalty-title">Уровни и привилегии</h2>
      <div className="tier-grid">
        {tiers.map((t) => {
          const isCurrent = t.id === tier.id;
          const isOpen = t.sort <= tier.sort || reached(t, stats);
          return (
            <article key={t.id} className={`card tier-card${isCurrent ? " is-current" : ""}${isOpen ? "" : " is-locked"}`}>
              <div className="row-between">
                <TierBadge tier={t} />
                {isCurrent ? (
                  <span className="badge badge-green">Сейчас</span>
                ) : !isOpen ? (
                  <Lock size={16} className="muted" aria-label="Ещё не открыт" />
                ) : null}
              </div>
              <p className="small muted">{condition(t)}</p>
              <ul className="tier-perks">
                {tierBenefits(t).map((b) => (
                  <li key={b}>
                    <Check size={15} aria-hidden="true" />
                    {b}
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>

      <div className="card stack loyalty-faq">
        <h3>Как это работает</h3>
        <ul>
          <li>Засчитываются только доставленные заказы. Отменённые заказы уровень не повышают.</li>
          <li>Уровень повышается автоматически сразу после доставки заказа, который выполнил условие.</li>
          <li>Скидка уровня применяется сама, вводить ничего не нужно.</li>
          <li>Скидка уровня и промокод не суммируются: в корзине применяется та, что выгоднее.</li>
          <li>Приоритетные заказы кухня видит первыми, поэтому их готовят и отправляют быстрее.</li>
        </ul>
        <Link href="/catalog" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
          Перейти в меню
        </Link>
      </div>
    </div>
  );
}
