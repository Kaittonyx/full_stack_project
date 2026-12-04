// Периоды отсутствия сотрудников и автоматическая смена статуса.
//
// Правила:
//  • Первый день периода: статус сотрудника становится «В отпуске» или «На больничном».
//  • Следующий день после последнего дня периода: статус возвращается на «Работает».
//  • «Уволен» автоматика не трогает никогда; при увольнении все периоды сотрудника закрываются.
//  • Если админ вручную поменял статус в середине периода, период считается завершённым досрочно
//    и автоматика больше не вмешивается.
//  • Возврат на «Работает» делается, только если статус всё ещё тот, что поставил период.
//  • Идущие подряд периоды (например, отпуск, а за ним больничный) переключаются без промежуточного «Работает».
//
// Серверной «службы» на Vercel нет, поэтому синхронизация запускается лениво: из getUsers() (lib/users.ts)
// и сразу после добавления/отмены периода. Запрос в базу один, по индексу.

import { audit } from "./audit";
import { todayKey } from "./analytics";
import {
  fmtDate,
  LEAVE_KIND_LABELS,
  type LeaveKind,
  type LeaveState,
  type StaffLeave,
} from "./leave-types";
import { prisma } from "./prisma";

const STATUS_LABELS: Record<string, string> = {
  working: "Работает",
  vacation: "В отпуске",
  sick_leave: "На больничном",
  dismissed: "Уволен",
};
const statusLabel = (s: string) => STATUS_LABELS[s] ?? s;

type Row = Awaited<ReturnType<typeof prisma.staffLeave.findMany>>[number];

function toLeave(row: Row): StaffLeave {
  return {
    id: row.id,
    userId: row.userId,
    kind: row.kind as LeaveKind,
    startDate: row.startDate,
    endDate: row.endDate,
    note: row.note,
    state: row.state as LeaveState,
  };
}

// Незавершённые периоды (запланированные и идущие), сгруппированные по сотруднику
export async function getOpenLeaves(): Promise<Map<string, StaffLeave[]>> {
  const map = new Map<string, StaffLeave[]>();
  try {
    const rows = await prisma.staffLeave.findMany({
      where: { state: { in: ["scheduled", "active"] } },
      orderBy: { startDate: "asc" },
    });
    for (const row of rows) {
      const leave = toLeave(row);
      map.set(leave.userId, [...(map.get(leave.userId) ?? []), leave]);
    }
  } catch (error) {
    // Например, таблица ещё не создана командой db:push. Страница должна работать и без неё.
    console.error("staff leaves read failed", error);
  }
  return map;
}

export async function findLeave(id: string): Promise<StaffLeave | undefined> {
  const row = await prisma.staffLeave.findUnique({ where: { id } });
  return row && row.state !== "done" ? toLeave(row) : undefined;
}

export async function createLeave(input: {
  userId: string;
  kind: LeaveKind;
  startDate: string;
  endDate: string;
  note: string;
  createdBy: string;
}): Promise<void> {
  await prisma.staffLeave.create({ data: input });
}

export async function deleteLeave(id: string): Promise<void> {
  await prisma.staffLeave.deleteMany({ where: { id } });
}

// Закрыть периоды сотрудника (когда статус поменяли вручную или уволили)
export async function closeLeaves(userId: string, states: LeaveState[]): Promise<void> {
  try {
    await prisma.staffLeave.updateMany({ where: { userId, state: { in: states } }, data: { state: "done" } });
  } catch (error) {
    console.error("staff leaves close failed", error);
  }
}

export async function syncStaffStatuses(): Promise<void> {
  try {
    const today = todayKey();

    // Что требует действия: период пора начать или пора закончить
    const due = await prisma.staffLeave.findMany({
      where: {
        OR: [
          { state: "scheduled", startDate: { lte: today } },
          { state: "active", endDate: { lt: today } },
        ],
      },
      orderBy: { startDate: "asc" },
    });
    if (due.length === 0) return;

    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(due.map((l) => l.userId))] } },
      select: { id: true, name: true, status: true },
    });
    const people = new Map<string, { name: string; status: string }>(
      users.map((u) => [u.id, { name: u.name, status: u.status }]),
    );

    async function setStatus(userId: string, status: string, reason: string) {
      const person = people.get(userId);
      if (!person || person.status === status) return;
      await prisma.user.update({ where: { id: userId }, data: { status } });
      await audit(
        null,
        "Статус изменён автоматически",
        `${person.name}: ${statusLabel(person.status)} → ${statusLabel(status)} (${reason})`,
      );
      person.status = status;
    }

    // 1) Закончившиеся периоды
    for (const leave of due.filter((l) => l.state === "active")) {
      // «Захватываем» период: если параллельный запрос уже обработал его, пропускаем
      const claimed = await prisma.staffLeave.updateMany({
        where: { id: leave.id, state: "active" },
        data: { state: "done" },
      });
      if (claimed.count === 0) continue;

      const person = people.get(leave.userId);
      if (!person || person.status !== leave.kind) continue; // статус уже меняли вручную или уволили

      // Если прямо сегодня начинается следующий период, переключим сразу на него (шаг 2)
      const nextStartsToday = due.some(
        (l) => l.userId === leave.userId && l.state === "scheduled" && l.startDate <= today && l.endDate >= today,
      );
      if (!nextStartsToday) await setStatus(leave.userId, "working", "период закончился");
    }

    // 2) Начавшиеся периоды
    for (const leave of due.filter((l) => l.state === "scheduled")) {
      const person = people.get(leave.userId);
      const alreadyOver = leave.endDate < today; // период целиком прошёл, пока никто не заходил на сайт
      const skip = !person || person.status === "dismissed" || alreadyOver;

      const claimed = await prisma.staffLeave.updateMany({
        where: { id: leave.id, state: "scheduled" },
        data: { state: skip ? "done" : "active" },
      });
      if (claimed.count === 0 || skip) continue;

      const kind = leave.kind as LeaveKind;
      await setStatus(
        leave.userId,
        kind,
        `${LEAVE_KIND_LABELS[kind].toLowerCase()} ${fmtDate(leave.startDate)}–${fmtDate(leave.endDate)}`,
      );
    }
  } catch (error) {
    // Автоматика не должна ломать страницы: просто попробуем при следующем запросе
    console.error("staff status sync failed", error);
  }
}
