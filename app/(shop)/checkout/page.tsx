import { redirect } from "next/navigation";
import AccessDenied from "@/components/AccessDenied";
import CheckoutForm from "@/components/CheckoutForm";
import { getStoredCart, summarize } from "@/lib/cart";
import { getSession } from "@/lib/auth";
import { formatPrice } from "@/lib/labels";
import { getLoyalty } from "@/lib/loyalty";
import { hasPreviousOrders } from "@/lib/orders";
import TierBadge from "@/components/TierBadge";
import { canAccess, routeRoles } from "@/lib/permissions";

export default async function CheckoutPage() {
  const { role, user } = await getSession();
  if (!user || !canAccess(role, "/checkout")) {
    return <AccessDenied allowed={routeRoles["/checkout"]} />;
  }

  const loyalty = await getLoyalty(user.id);
  const s = await summarize(await getStoredCart(), await hasPreviousOrders(user.id), loyalty.tier);
  if (s.lines.length === 0 || s.promoError) redirect("/cart");

  return (
    <div className="container section">
      <div className="page-head">
        <h1>Оформление заказа</h1>
      </div>
      <div className="cart-layout">
        <CheckoutForm addresses={user.addresses ?? []} />
        <aside className="card stack">
          <div className="row-between">
            <h3>Состав заказа</h3>
            <TierBadge tier={loyalty.tier} />
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {s.lines.map((l) => (
              <div key={l.item.key} className="row-between small">
                <span>
                  {l.name}
                  {l.size ? `, ${l.size}` : ""} ×{l.item.quantity}
                </span>
                <span>{formatPrice(l.unitPrice * l.item.quantity)}</span>
              </div>
            ))}
          </div>
          <div>
            {s.discount > 0 && (
              <div className="sum-row">
                <span className="muted">
                  Скидка {s.discountSource === "loyalty" ? `уровня ${s.tier?.name}` : `по промокоду ${s.promo}`}
                </span>
                <span>−{formatPrice(s.discount)}</span>
              </div>
            )}
            <div className="sum-row">
              <span className="muted">Доставка</span>
              <span>{s.deliveryFee === 0 ? "бесплатно" : formatPrice(s.deliveryFee)}</span>
            </div>
            {loyalty.tier.priority && (
              <p className="small tier-note">Ваш заказ приоритетный: кухня приготовит его в первую очередь.</p>
            )}
            <div className="sum-row sum-total">
              <span>Итого</span>
              <span>{formatPrice(s.total)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
