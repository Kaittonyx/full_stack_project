import AccessDenied from "@/components/AccessDenied";
import ListFilters from "@/components/ListFilters";
import { getAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { formatDate, formatTime } from "@/lib/labels";
import { canAccess, roleLabels, routeRoles } from "@/lib/permissions";
import { getUserMap } from "@/lib/users";

export const metadata = { title: "Журнал действий" };

export default async function AuditPage() {
  const { role } = await getSession();
  if (!canAccess(role, "/admin/audit")) {
    return <AccessDenied allowed={routeRoles["/admin/audit"]} />;
  }

  const [log, people] = await Promise.all([getAuditLog(300), getUserMap()]);

  return (
    <>
      <div className="page-head">
        <h1>Журнал действий</h1>
        <p className="muted">Последние 300 событий: входы, заказы, смена статусов, меню, промокоды, сотрудники.</p>
      </div>
      <ListFilters searchPlaceholder="Поиск по сотруднику или действию">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Когда</th>
                <th>Кто</th>
                <th>Действие</th>
                <th>Подробности</th>
              </tr>
            </thead>
            <tbody>
              {log.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    Событий пока нет
                  </td>
                </tr>
              )}
              {log.map((e) => {
                const who = e.actorId ? people.get(e.actorId) : undefined;
                return (
                  <tr key={e.id} data-filter-item>
                    <td className="small">
                      {formatDate(e.at.toISOString())}, {formatTime(e.at.toISOString())}
                    </td>
                    <td>
                      {who ? (
                        <>
                          <strong>{who.name}</strong>
                          <div className="small muted">{roleLabels[who.role]}</div>
                        </>
                      ) : (
                        <span className="muted">Система</span>
                      )}
                    </td>
                    <td>{e.action}</td>
                    <td className="small muted">{e.details}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ListFilters>
    </>
  );
}
