import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MapPin, Phone } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import { EmployeeEditForm } from "@/components/StaffForms";
import ModalButton from "@/components/ModalButton";
import { auditCategory, AUDIT_CATEGORIES, getAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { formatDate, formatTime } from "@/lib/labels";
import { canAccess, roleLabels, routeRoles } from "@/lib/permissions";
import { getUserById } from "@/lib/users";

export const metadata = { title: "Профиль пользователя" };

const statusLabels: Record<string, string> = {
  working: "Работает",
  vacation: "В отпуске",
  sick_leave: "На больничном",
  dismissed: "Уволен",
};

export default async function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { role } = await getSession();
  if (!canAccess(role, "/admin/staff")) {
    return <AccessDenied allowed={routeRoles["/admin/staff"]} />;
  }

  const { id } = await params;
  const person = await getUserById(id);
  if (!person) notFound();

  const log = await getAuditLog(200, person.id);
  const isStaff = person.role !== "customer";
  const categoryLabel = new Map<string, string>(AUDIT_CATEGORIES.map((c) => [c.value, c.label]));

  return (
    <>
      <Link href="/admin/audit" className="muted small icon-row" style={{ marginBottom: 12 }}>
        <ArrowLeft size={14} /> Журнал действий
      </Link>

      <div className="page-head">
        <h1>{person.name}</h1>
        <p className="muted">
          {roleLabels[person.role]}
          {isStaff && ` · ${statusLabels[person.status ?? "working"]}`}
        </p>
      </div>

      <div className="card stack" style={{ marginBottom: 24 }}>
        <div className="icon-row">
          <Mail size={16} /> <span>{person.email}</span>
        </div>
        <div className="icon-row">
          <Phone size={16} /> <span>{person.phone || "—"}</span>
        </div>
        {person.role === "customer" && (
          <div>
            <div className="muted small icon-row" style={{ marginBottom: 6 }}>
              <MapPin size={14} /> Адреса доставки
            </div>
            {(person.addresses ?? []).length === 0 ? (
              <span className="muted">Адресов нет</span>
            ) : (
              <ul className="stack" style={{ gap: 8, paddingLeft: 0, listStyle: "none" }}>
                {(person.addresses ?? []).map((a) => (
                  <li key={a.id}>
                    <strong>{a.label}:</strong> {a.line}
                    {a.comment && <div className="muted small">{a.comment}</div>}
                  </li>
                ))}
              </ul>
            )}
            <p className="muted small" style={{ marginTop: 6 }}>
              Если адрес менялся, это видно ниже в действиях («Изменил адрес»).
            </p>
          </div>
        )}
        {isStaff && (
          <div>
            <ModalButton
              label="Роль и статус"
              title={`${person.name}: роль и статус`}
              className="btn btn-sm"
              resetKey={`${person.role}|${person.status}`}
            >
              <EmployeeEditForm user={person} />
            </ModalButton>
          </div>
        )}
      </div>

      <h2 style={{ marginBottom: 12 }}>Действия пользователя</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Когда</th>
              <th>Тип</th>
              <th>Действие</th>
              <th>Подробности</th>
            </tr>
          </thead>
          <tbody>
            {log.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  Действий пока нет
                </td>
              </tr>
            )}
            {log.map((e) => (
              <tr key={e.id}>
                <td className="small">
                  {formatDate(e.at.toISOString())}, {formatTime(e.at.toISOString())}
                </td>
                <td className="small muted">{categoryLabel.get(auditCategory(e.action))}</td>
                <td>{e.action}</td>
                <td className="small muted">{e.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {log.length === 200 && <p className="muted small">Показаны последние 200 действий.</p>}
    </>
  );
}
