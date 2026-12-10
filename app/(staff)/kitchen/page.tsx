import AccessDenied from "@/components/AccessDenied";
import AutoRefresh from "@/components/AutoRefresh";
import ListFilters from "@/components/ListFilters";
import { getUserMap } from "@/lib/users";
import { getSession } from "@/lib/auth";
import { formatTime } from "@/lib/labels";
import { kitchenFinish, kitchenStart } from "@/lib/order-actions";
import { getOrdersByStatus } from "@/lib/orders";
import { canAccess, routeRoles } from "@/lib/permissions";
import type { OrderStatus } from "@/lib/types";
import { Bike, MessageSquare, Zap } from "lucide-react";
import TierBadge from "@/components/TierBadge";
import { getTiers } from "@/lib/loyalty";

export const metadata = { title: "Кухня" };
const columns: {
    statuses: OrderStatus[];
    title: string;
    action: ((formData: FormData) => Promise<void>) | null;
    actionLabel: string;
}[] = [
    { statuses: ["CONFIRMED"], title: "Новые", action: kitchenStart, actionLabel: "Принять в работу" },
    { statuses: ["PREPARING"], title: "Готовятся", action: kitchenFinish, actionLabel: "Отметить готовым" },
    { statuses: ["READY", "ASSIGNED_TO_COURIER"], title: "Ждут курьера", action: null, actionLabel: "" },
];

export default async function KitchenPage() {
    const { role } = await getSession();
  const people = await getUserMap();
  const getUser = (id?: string | null) => (id ? people.get(id) : undefined);

    if (!canAccess(role, "/kitchen")) {
        return <AccessDenied allowed={routeRoles["/kitchen"]} />;
    }

    const tiers = await getTiers();
    const tierOf = (id?: string | null) => tiers.find((t) => t.id === id);
    const lists = await Promise.all(
    columns.map(async (col) => ({ col, list: await getOrdersByStatus(...col.statuses) })),
  );

  return (
        <>
            <AutoRefresh seconds={4} />
            <div className="page-head">
                <h1>Кухня</h1>
                <p className="muted">
                    Очередь заказов. Приоритетные заказы (постоянные клиенты) стоят первыми. Когда вы отметите
                    заказ готовым, курьер назначится автоматически.
                </p>
            </div>

            <ListFilters
                options={[
                    { value: "comment", label: "С комментарием" },
                    { value: "courier", label: "Курьер назначен" },
                    { value: "priority", label: "Приоритетные" },
                ]}
                searchPlaceholder="Поиск по номеру заказа или блюду"
            >
                <div className="kanban">
                    {lists.map(({ col, list }) => {
                        return (
                            <div key={col.title} className="column">
                                <div className="column-title">
                                    <span>{col.title}</span>
                                    <span className="badge badge-gray">{list.length}</span>
                                </div>

                                {list.length === 0 && <p className="muted small">Пока пусто</p>}

                                {list.map((o) => (
                                    <article
                                        key={o.id}
                                        className={`ticket${o.priority ? " ticket-priority" : ""}`}
                                        data-filter-item
                                        data-filter={`${o.comment ? "comment " : ""}${o.courierId ? "courier " : ""}${o.priority ? "priority" : ""}`}
                                    >
                                        <div className="row-between">
                                            <strong>{o.number}</strong>
                                            <span className="muted small">с {formatTime(o.createdAt)}</span>
                                        </div>
                                        {o.priority && (
                                            <div className="priority-row">
                                                <span className="priority-tag">
                                                    <Zap size={13} aria-hidden="true" />
                                                    Приоритет
                                                </span>
                                                {tierOf(o.loyaltyTier) && <TierBadge tier={tierOf(o.loyaltyTier)!} />}
                                            </div>
                                        )}
                                        <ul>
                                            {o.items.map((i, idx) => (
                                                <li key={idx}>
                                                    {/* своя пицца из конструктора: повар видит, как её собрали */}
                                                    {i.image && (
                                                        // eslint-disable-next-line @next/next/no-img-element
                                                        <img className="ticket-pic" src={i.image} alt="Как клиент собрал пиццу" />
                                                    )}
                                                    {i.name}
                                                    {i.size ? `, ${i.size}` : ""} ×{i.quantity}
                                                    {i.details && <div className="detail">{i.details}</div>}
                                                </li>
                                            ))}
                                        </ul>
                                        {o.comment && (
                                            <div className="note icon-row">
                                                <MessageSquare size={18} />
                                                {o.comment}
                                            </div>
                                        )}
                                        {o.courierId && (
                                            <div className="small muted icon-row">
                                                <Bike size={16} />
                                                Курьер: {getUser(o.courierId)?.name}
                                            </div>
                                        )}
                                        {col.action && (
                                            <form action={col.action}>
                                                <input type="hidden" name="id" value={o.id} />
                                                <button type="submit" className="btn btn-primary btn-sm">
                                                    {col.actionLabel}
                                                </button>
                                            </form>
                                        )}
                                    </article>
                                ))}
                            </div>
                        );
                    })}
                </div>
            </ListFilters>
        </>
    );
}