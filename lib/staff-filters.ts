import { list, num, str, type SP } from "./list-query";
import { roleLabels } from "./permissions";
import type { EmployeeStatus, User } from "./types";

export const STAFF_STATUS_LABELS: Record<EmployeeStatus, string> = {
  working: "Работает",
  vacation: "В отпуске",
  sick_leave: "На больничном",
  dismissed: "Уволен",
};

export type StaffSort =
  | "name-asc"
  | "name-desc"
  | "role-asc"
  | "role-desc"
  | "email-asc"
  | "email-desc"
  | "phone-asc"
  | "phone-desc"
  | "status-asc"
  | "status-desc";

export const STAFF_SORT_OPTIONS: { value: StaffSort; label: string }[] = [
  { value: "name-asc", label: "Имя (А-Я)" },
  { value: "name-desc", label: "Имя (Я-А)" },
  { value: "role-asc", label: "Роль (А-Я)" },
  { value: "role-desc", label: "Роль (Я-А)" },
  { value: "email-asc", label: "Email (А-Я)" },
  { value: "email-desc", label: "Email (Я-А)" },
  { value: "phone-asc", label: "Телефон (по возрастанию)" },
  { value: "phone-desc", label: "Телефон (по убыванию)" },
  { value: "status-asc", label: "Статус (А-Я)" },
  { value: "status-desc", label: "Статус (Я-А)" },
];

export type StaffQuery = {
  q: string;
  role: string[];
  status: string[];
  sort: string;
  page?: number;
  per?: number;
};

export function parseStaffQuery(sp: SP): StaffQuery {
  return {
    q: str(sp, "q").slice(0, 100),
    role: list(sp, "role"),
    status: list(sp, "status"),
    sort: str(sp, "sort") || "name-asc",
    page: num(sp, "page"),
    per: num(sp, "per"),
  };
}

function isStaffSort(value: string): value is StaffSort {
  return STAFF_SORT_OPTIONS.some((o) => o.value === value);
}

function sortValue(user: User, sort: StaffSort): string {
  switch (sort) {
    case "name-asc":
    case "name-desc":
      return user.name;
    case "role-asc":
    case "role-desc":
      return roleLabels[user.role];
    case "email-asc":
    case "email-desc":
      return user.email;
    case "phone-asc":
    case "phone-desc":
      return user.phone;
    case "status-asc":
    case "status-desc":
      return STAFF_STATUS_LABELS[user.status ?? "working"];
  }
}

const norm = (s: string) => s.toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ").trim();
const digits = (s: string) => s.replace(/\D/g, "");

/**
 * Фильтрует и сортирует сотрудников.
 * opts.ignore нужен для счётчиков на кнопках: у кнопок «Роль» счётчик считается без фильтра по роли,
 * у кнопок «Статус» — без фильтра по статусу (так же, как в заказах).
 */
export function filterStaff(
  all: User[],
  q: StaffQuery,
  opts: { ignore?: "role" | "status" } = {},
): User[] {
  const words = norm(q.q).split(" ").filter(Boolean);

  const result = all.filter((u) => {
    const status = u.status ?? "working";
    if (opts.ignore !== "role" && q.role.length && !q.role.includes(u.role)) return false;
    if (opts.ignore !== "status" && q.status.length && !q.status.includes(status)) return false;

    if (words.length) {
      const hay = norm([u.name, u.email, u.phone, roleLabels[u.role], STAFF_STATUS_LABELS[status]].join(" "));
      const phone = digits(u.phone);
      const ok = words.every((w) => {
        const wd = digits(w);
        return hay.includes(w) || (wd.length >= 3 && phone.includes(wd));
      });
      if (!ok) return false;
    }
    return true;
  });

  const sort = isStaffSort(q.sort) ? q.sort : "name-asc";
  const direction = sort.endsWith("-desc") ? -1 : 1;
  const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });

  return result.sort(
    (a, b) =>
      direction * collator.compare(sortValue(a, sort), sortValue(b, sort)) || collator.compare(a.name, b.name),
  );
}
