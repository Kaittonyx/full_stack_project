// Типы и простые функции для периодов отсутствия.
// Здесь нет обращений к базе, поэтому файл можно импортировать и в клиентских компонентах.

export type LeaveKind = "vacation" | "sick_leave";
export type LeaveState = "scheduled" | "active"; // завершённые (done) в интерфейсе не показываем

export type StaffLeave = {
  id: string;
  userId: string;
  kind: LeaveKind;
  startDate: string; // YYYY-MM-DD, первый день
  endDate: string; // YYYY-MM-DD, последний день включительно
  note: string;
  state: LeaveState;
};

export const LEAVE_KINDS: LeaveKind[] = ["vacation", "sick_leave"];

export const LEAVE_KIND_LABELS: Record<LeaveKind, string> = {
  vacation: "Отпуск",
  sick_leave: "Больничный",
};

// 2026-12-04 -> 04.12.2026
export const fmtDate = (key: string) => key.split("-").reverse().join(".");

export function isDateKey(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDaysKey(key: string, n: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// Периоды пересекаются, если хотя бы один день общий (границы включительно)
export function overlaps(aFrom: string, aTo: string, bFrom: string, bTo: string): boolean {
  return aFrom <= bTo && bFrom <= aTo;
}
