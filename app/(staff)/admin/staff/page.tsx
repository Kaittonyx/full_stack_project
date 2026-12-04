import Link from "next/link";
import { Pencil, UserPlus } from "lucide-react";
import AccessDenied from "@/components/AccessDenied";
import FilterBar, { type FilterField } from "@/components/FilterBar";
import ModalButton from "@/components/ModalButton";
import Pagination from "@/components/Pagination";
import { EmployeeCreateForm, EmployeeEditForm } from "@/components/StaffForms";
import { getUsers } from "@/lib/users";
import { getSession } from "@/lib/auth";
import { canAccess, roleLabels, routeRoles, type Role } from "@/lib/permissions";
import { paginate, toQuery, type SP } from "@/lib/list-query";
import {
  filterStaff,
  parseStaffQuery,
  STAFF_SORT_OPTIONS,
  STAFF_STATUS_LABELS,
} from "@/lib/staff-filters";
import type { EmployeeStatus } from "@/lib/types";

export const metadata = { title: "Сотрудники" };

const statusBadge: Record<EmployeeStatus, string> = {
  working: "badge-green",
  vacation: "badge-orange",
  sick_leave: "badge-purple",
  dismissed: "badge-gray",
};

// Порядок кнопок-ролей над таблицей
const STAFF_ROLES: Role[] = ["admin", "manager", "cook", "courier"];

export default async function StaffPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { role } = await getSession();
  const users = await getUsers();
  if (!canAccess(role, "/admin/staff")) {
    return <AccessDenied allowed={routeRoles["/admin/staff"]} />;
  }

  const sp = await searchParams;
  const query = parseStaffQuery(sp);
  const current = toQuery(sp);

  const all = users.filter((u) => u.role !== "customer");
  const filtered = filterStaff(all, query);
  const pageData = paginate(filtered, query.page, query.per);

  // Счётчики на кнопках: роли считаем без фильтра по роли, статусы — без фильтра по статусу
  const roleCounts = new Map<string, number>();
  for (const u of filterStaff(all, query, { ignore: "role" })) {
    roleCounts.set(u.role, (roleCounts.get(u.role) ?? 0) + 1);
  }
  const statusCounts = new Map<string, number>();
  for (const u of filterStaff(all, query, { ignore: "status" })) {
    const s = u.status ?? "working";
    statusCounts.set(s, (statusCounts.get(s) ?? 0) + 1);
  }

  const fields: FilterField[] = [
    {
      type: "multi",
      name: "role",
      label: "Роль",
      options: STAFF_ROLES.map((r) => ({
        value: r,
        label: roleLabels[r],
        count: roleCounts.get(r) ?? 0,
      })),
    },
    {
      type: "multi",
      name: "status",
      label: "Статус",
      options: (Object.keys(STAFF_STATUS_LABELS) as EmployeeStatus[]).map((s) => ({
        value: s,
        label: STAFF_STATUS_LABELS[s],
        count: statusCounts.get(s) ?? 0,
      })),
    },
  ];

  return (
    <>
      <div className="page-head">
        <div className="row-between">
          <div>
            <h1>Сотрудники</h1>
            <p className="muted">Всего: {all.length}</p>
          </div>
          <ModalButton
            label={
              <>
                <UserPlus size={16} />
                Новый сотрудник
              </>
            }
            title="Новый сотрудник"
            className="btn btn-primary btn-sm"
            resetKey={String(all.length)}
          >
            <EmployeeCreateForm />
          </ModalButton>
        </div>
      </div>

      <FilterBar
        fields={fields}
        searchPlaceholder="Поиск по имени, email или телефону"
        sortOptions={STAFF_SORT_OPTIONS}
        found={filtered.length}
        total={all.length}
      />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Имя</th>
              <th>Роль</th>
              <th>Статус</th>
              <th>Email</th>
              <th>Телефон</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pageData.items.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  {all.length === 0 ? (
                    "Сотрудников пока нет"
                  ) : (
                    <>
                      По этим условиям сотрудников не найдено.{" "}
                      <Link href="/admin/staff" className="dish-link">
                        Сбросить фильтры
                      </Link>
                    </>
                  )}
                </td>
              </tr>
            )}
            {pageData.items.map((u) => {
              const status = u.status ?? "working";
              return (
                <tr key={u.id}>
                  <td>
                    <span className="icon-row">
                      <span className="avatar">{u.name[0]}</span>
                      <Link href={`/admin/staff/${u.id}`}>
                        <strong>{u.name}</strong>
                      </Link>
                    </span>
                  </td>
                  <td>
                    <span className="badge badge-blue">{roleLabels[u.role]}</span>
                  </td>
                  <td>
                    <span className={`badge ${statusBadge[status]}`}>{STAFF_STATUS_LABELS[status]}</span>
                  </td>
                  <td className="small muted">{u.email}</td>
                  <td className="small">{u.phone}</td>
                  <td className="right">
                    <ModalButton
                      label={<Pencil size={14} />}
                      title={`${u.name}: роль и статус`}
                      className="icon-btn"
                      resetKey={`${u.role}|${status}`}
                    >
                      <EmployeeEditForm user={u} />
                    </ModalButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Pagination path="/admin/staff" query={current} {...pageData} />
    </>
  );
}
