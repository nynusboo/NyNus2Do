import { useEffect, useMemo, useRef } from "react";
import type { CalendarEvent, TodoItem } from "../types";
import {
  extractLocalDateFromIso,
  extractLocalTimeFromIso,
  getLocalDateStr,
  timeToMinutes,
} from "../utils/date";
import { playGlassChime, sendDesktopNotification } from "../utils/sound";

interface UseRemindersOptions {
  todos: TodoItem[];
  events: CalendarEvent[];
  reminderMinutes: number;
}

export function useReminders({ todos, events, reminderMinutes }: UseRemindersOptions): void {
  const notifiedRef = useRef<Set<string>>(new Set());
  const stateRef = useRef({ todos, events, reminderMinutes });
  stateRef.current = { todos, events, reminderMinutes };

  const todayStr = getLocalDateStr();
  const hasTodayTimedItems = useMemo(() => {
    if (todos.some((t) => !t.completed && !t.allDay && Boolean(t.time) && t.date === todayStr)) {
      return true;
    }
    return events.some((ev) => !ev.allDay && extractLocalDateFromIso(ev.startIso) === todayStr);
  }, [todos, events, todayStr]);

  useEffect(() => {
    if (reminderMinutes <= 0 || !hasTodayTimedItems) return;

    const check = () => {
      const { todos: curTodos, events: curEvents, reminderMinutes: lead } = stateRef.current;
      if (lead <= 0) return;

      const now = new Date();
      const todayStr = getLocalDateStr(now);
      const nowMin = now.getHours() * 60 + now.getMinutes();

      let firedAny = false;

      const syncedIds = new Set<string>();
      for (const todo of curTodos) {
        if (todo.googleEventId) syncedIds.add(todo.googleEventId);
        if (todo.completed || todo.allDay || !todo.time || todo.date !== todayStr) continue;
        const startMin = timeToMinutes(todo.time);
        const diff = startMin - nowMin;
        if (diff >= 0 && diff <= lead) {
          const key = `todo_${todo.id}_${todo.date}_${todo.time}`;
          if (!notifiedRef.current.has(key)) {
            notifiedRef.current.add(key);
            firedAny = true;
            const body = diff === 0 ? `Đến giờ: ${todo.title}` : `Còn ${diff} phút: ${todo.title}`;
            void sendDesktopNotification(`NyNus2Do · ${todo.time}`, body);
          }
        }
      }

      for (const ev of curEvents) {
        if (ev.allDay || (ev.rawEventId && syncedIds.has(ev.rawEventId))) continue;
        const evDate = extractLocalDateFromIso(ev.startIso);
        if (evDate !== todayStr) continue;
        const evTime = extractLocalTimeFromIso(ev.startIso);
        const startMin = timeToMinutes(evTime);
        const diff = startMin - nowMin;
        if (diff >= 0 && diff <= lead) {
          const key = `evt_${ev.id}_${ev.startIso}`;
          if (!notifiedRef.current.has(key)) {
            notifiedRef.current.add(key);
            firedAny = true;
            const body = diff === 0 ? `Đến giờ: ${ev.title}` : `Còn ${diff} phút: ${ev.title}`;
            void sendDesktopNotification(`Lịch Google · ${evTime}`, body);
          }
        }
      }

      if (firedAny) {
        playGlassChime();
      }
    };

    check();
    const id = window.setInterval(check, 30_000);
    return () => window.clearInterval(id);
  }, [reminderMinutes, hasTodayTimedItems]);
}
