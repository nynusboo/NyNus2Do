import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Calendar, Check, ChevronDown, ChevronUp, MapPin, Plus, Timer } from "lucide-react";
import type { CalendarEvent, TaskPalette, TodoItem } from "../types";
import {
  addDays,
  extractLocalDateFromIso,
  extractLocalTimeFromIso,
  getLocalDateStr,
  timeToMinutes,
} from "../utils/date";
import { resolveTodoColor } from "../utils/palettes";

interface ScheduleFeedProps {
  todos: TodoItem[];
  events: CalendarEvent[];
  taskPalette: TaskPalette;
  focusDate: string;
  scrollTrigger: number;
  activePomodoroTaskId: string | null;
  onSelectDate: (date: string) => void;
  onToggleTodo: (id: string) => void;
  onEditTodo: (todo: TodoItem) => void;
  onEditGoogleEvent: (ev: CalendarEvent) => void;
  onRescheduleOverdue: () => void;
  onCreateForDate: (date: string) => void;
  onFocusPomodoro: (id: string, title: string) => void;
}

type DayEntry =
  | { kind: "event"; sortMin: number; event: CalendarEvent }
  | { kind: "todo"; sortMin: number; todo: TodoItem }
  | { kind: "now"; sortMin: number };

const SHORT_WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function parseDayInfo(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return {
    weekday: SHORT_WEEKDAYS[dt.getDay()],
    dayNum: d,
    monthNum: m,
    isFirstOfMonth: d === 1,
  };
}

function diffDays(fromStr: string, toStr: string): number {
  const [y1, m1, d1] = fromStr.split("-").map(Number);
  const [y2, m2, d2] = toStr.split("-").map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86_400_000);
}

function formatTodoTimeLabel(todo: TodoItem): string | null {
  if (todo.allDay) return "Cả ngày";
  if (todo.time && todo.endTime) return `${todo.time} – ${todo.endTime}`;
  if (todo.time) return todo.time;
  return null;
}

interface ScheduleDayRowProps {
  dayStr: string;
  isToday: boolean;
  isSelected: boolean;
  nowMin: number;
  dayEvents: CalendarEvent[];
  dayTodos: TodoItem[];
  taskPalette: TaskPalette;
  activePomodoroTaskId: string | null;
  onSelectDate: (date: string) => void;
  onToggleTodo: (id: string) => void;
  onEditTodo: (todo: TodoItem) => void;
  onEditGoogleEvent: (ev: CalendarEvent) => void;
  onCreateForDate: (date: string) => void;
  onFocusPomodoro: (id: string, title: string) => void;
}

const ScheduleDayRow = memo(function ScheduleDayRow({
  dayStr,
  isToday,
  isSelected,
  nowMin,
  dayEvents,
  dayTodos,
  taskPalette,
  activePomodoroTaskId,
  onSelectDate,
  onToggleTodo,
  onEditTodo,
  onEditGoogleEvent,
  onCreateForDate,
  onFocusPomodoro,
}: ScheduleDayRowProps) {
  const info = parseDayInfo(dayStr);

  const entries = useMemo(() => {
    const list: DayEntry[] = [];
    for (const ev of dayEvents) {
      const sortMin = ev.allDay ? -1 : timeToMinutes(extractLocalTimeFromIso(ev.startIso));
      list.push({ kind: "event", sortMin, event: ev });
    }
    for (const t of dayTodos) {
      const isAllDay = Boolean(t.allDay);
      const sortMin = isAllDay
        ? -1
        : t.time
          ? timeToMinutes(t.time)
          : 1440 + Number(t.completed);
      list.push({ kind: "todo", sortMin, todo: t });
    }
    if (isToday) {
      list.push({ kind: "now", sortMin: nowMin });
    }
    list.sort((a, b) => a.sortMin - b.sortMin);
    return list;
  }, [dayEvents, dayTodos, isToday, nowMin]);

  const hasItems = dayEvents.length > 0 || dayTodos.length > 0;
  const isCompactEmpty = !hasItems && !isToday && !isSelected;

  if (isCompactEmpty) {
    return (
      <div
        data-date={dayStr}
        onClick={() => onSelectDate(dayStr)}
        className="group/day flex items-center justify-between gap-2 py-0.5 px-1.5 -mx-1.5 rounded-lg border-t border-[var(--glass-line)]/70 scroll-mt-1 hover:bg-[var(--glass-surface)] transition cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0 select-none">
          <span className="w-6 text-[11.5px] font-semibold uppercase text-[var(--text-secondary)]">
            {info.weekday}
          </span>
          <span className="text-[12px] font-medium tabular-nums text-[var(--text-muted)]">
            {info.dayNum}
          </span>
          {info.isFirstOfMonth && (
            <span className="text-[9.5px] text-[var(--text-muted)] tabular-nums">
              Thg {info.monthNum}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCreateForDate(dayStr);
          }}
          title="Thêm việc vào ngày này"
          className="opacity-0 group-hover/day:opacity-100 w-5 h-5 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer transition"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <div
      data-date={dayStr}
      onClick={() => onSelectDate(dayStr)}
      className={`group/day flex items-stretch gap-2 py-1.5 border-t border-[var(--glass-line)] scroll-mt-1 ${
        isSelected && !isToday ? "bg-[var(--glass-surface)] rounded-xl px-1 -mx-1" : ""
      }`}
    >
      {/* Left Google Calendar-style Date Column */}
      <div className="w-10 shrink-0 flex flex-col items-center pt-0.5 select-none">
        <span
          className={`text-[12px] font-semibold uppercase tracking-wide ${
            isToday ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"
          }`}
        >
          {info.weekday}
        </span>
        <span
          className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-semibold tabular-nums transition ${
            isToday
              ? "bg-[var(--accent)] text-[var(--accent-ink)] shadow-sm"
              : isSelected
                ? "ring-1 ring-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--text-primary)]"
                : "text-[var(--text-primary)]"
          }`}
        >
          {info.dayNum}
        </span>
        {(info.isFirstOfMonth || isToday) && (
          <span className="mt-0.5 text-[9.5px] text-[var(--text-muted)] tabular-nums">
            Thg {info.monthNum}
          </span>
        )}
      </div>

      {/* Right Schedule Items Column */}
      <div className="flex-1 min-w-0 space-y-1">
        {!hasItems && !isToday && (
          <div className="h-6.5 flex items-center justify-between px-2 rounded-xl text-[10.5px] text-[var(--text-muted)]/60 group-hover/day:bg-[var(--glass-surface)] transition">
            <span>—</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCreateForDate(dayStr);
              }}
              title="Thêm việc vào ngày này"
              className="opacity-0 group-hover/day:opacity-100 w-5 h-5 rounded-md flex items-center justify-center hover:text-[var(--accent)] cursor-pointer transition"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        )}

        {entries.map((entry, idx) => {
          if (entry.kind === "now") {
            return (
              <div key={`now-${idx}`} className="flex items-center gap-1.5 py-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--now-line)] shadow-[0_0_6px_var(--now-line)] shrink-0" />
                <div className="h-px flex-1 bg-[var(--now-line)]/75" />
              </div>
            );
          }

          if (entry.kind === "event") {
            const ev = entry.event;
            const timeLabel = ev.allDay
              ? "Cả ngày"
              : `${extractLocalTimeFromIso(ev.startIso)} – ${extractLocalTimeFromIso(ev.endIso)}`;
            const canEdit = Boolean(ev.rawEventId);
            return (
              <div
                key={ev.id}
                onClick={
                  canEdit
                    ? (e) => {
                        e.stopPropagation();
                        onEditGoogleEvent(ev);
                      }
                    : undefined
                }
                className={`rounded-xl px-2 py-1.5 flex items-start gap-1.5 border-l-[3px] ${
                  canEdit ? "cursor-pointer hover:brightness-110 transition" : ""
                }`}
                style={{
                  borderLeftColor: ev.accountColor,
                  backgroundColor: `color-mix(in srgb, ${ev.accountColor} var(--card-tint-pct, 20%), var(--card-base, transparent))`,
                  boxShadow: "inset 0 0 0 0.5px rgba(255,255,255,0.08)",
                }}
              >
                <Calendar
                  className="w-3 h-3 mt-0.5 shrink-0"
                  style={{ color: ev.accountColor }}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] font-medium leading-snug truncate">{ev.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
                    <span className="tabular-nums">{timeLabel}</span>
                    {ev.location && (
                      <span className="inline-flex items-center gap-0.5 text-[var(--text-muted)] truncate max-w-[110px]">
                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                        {ev.location}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          const todo = entry.todo;
          const taskColor = resolveTodoColor(todo, taskPalette);
          const isActivePomodoro = activePomodoroTaskId === todo.id;
          const timeLabel = formatTodoTimeLabel(todo);

          return (
            <div
              key={todo.id}
              className={`group/item rounded-xl px-2 py-1.5 flex items-start gap-1.5 border-l-[3px] transition ${
                todo.completed ? "opacity-50" : ""
              }`}
              style={{
                borderLeftColor: taskColor,
                backgroundColor: isActivePomodoro
                  ? `color-mix(in srgb, ${taskColor} 32%, var(--card-base, transparent))`
                  : `color-mix(in srgb, ${taskColor} var(--card-tint-pct, 20%), var(--card-base, transparent))`,
                boxShadow: isActivePomodoro
                  ? `inset 0 0 0 1px ${taskColor}`
                  : "inset 0 0 0 0.5px rgba(255,255,255,0.08)",
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleTodo(todo.id);
                }}
                data-checked={todo.completed}
                aria-label={todo.completed ? "Chưa xong" : "Hoàn thành"}
                className="tx-check mt-0.5"
                style={
                  todo.completed
                    ? { backgroundColor: taskColor, borderColor: taskColor }
                    : undefined
                }
              >
                {todo.completed && <Check className="w-3 h-3 stroke-[2.75]" />}
              </button>

              <div
                className="flex-1 min-w-0 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditTodo(todo);
                }}
              >
                <p
                  className={`text-[12px] font-medium leading-snug break-words ${
                    todo.completed ? "line-through text-[var(--text-muted)]" : ""
                  }`}
                >
                  {todo.title}
                </p>
                {(timeLabel ||
                  todo.pomodorosDone > 0 ||
                  todo.googleEventId ||
                  (todo.repeat && todo.repeat !== "none") ||
                  todo.notes) && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
                    {timeLabel && <span className="tabular-nums">{timeLabel}</span>}
                    {todo.repeat && todo.repeat !== "none" && (
                      <span title="Lặp lại" className="text-[var(--accent)] font-semibold">
                        ↻
                      </span>
                    )}
                    {todo.googleEventId && (
                      <span
                        title="Đã đồng bộ Google Calendar"
                        className="px-1 rounded bg-[var(--glass-surface-hover)] text-[8.5px] font-semibold text-[var(--accent)]"
                      >
                        G
                      </span>
                    )}
                    {todo.pomodorosDone > 0 && (
                      <span className="tabular-nums">🍅 {todo.pomodorosDone}</span>
                    )}
                    {todo.notes && (
                      <span className="truncate max-w-[120px] text-[var(--text-muted)]">
                        {todo.notes}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {!todo.completed && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFocusPomodoro(todo.id, todo.title);
                  }}
                  title="Focus Pomodoro"
                  className="opacity-0 group-hover/item:opacity-100 w-5 h-5 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer shrink-0 transition"
                >
                  <Timer className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {(hasItems || isToday) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreateForDate(dayStr);
            }}
            className="opacity-0 group-hover/day:opacity-100 inline-flex items-center gap-1 text-[9.5px] text-[var(--text-muted)] hover:text-[var(--accent)] px-1 cursor-pointer transition"
          >
            <Plus className="w-3 h-3" />
            <span>Thêm</span>
          </button>
        )}
      </div>
    </div>
  );
});

const EMPTY_EVENTS: CalendarEvent[] = [];
const EMPTY_TODOS: TodoItem[] = [];

export function ScheduleFeed({
  todos,
  events,
  taskPalette,
  focusDate,
  scrollTrigger,
  activePomodoroTaskId,
  onSelectDate,
  onToggleTodo,
  onEditTodo,
  onEditGoogleEvent,
  onRescheduleOverdue,
  onCreateForDate,
  onFocusPomodoro,
}: ScheduleFeedProps) {
  const [clockTick, setClockTick] = useState(() => {
    const d = new Date();
    return {
      todayStr: getLocalDateStr(d),
      nowMin: d.getHours() * 60 + d.getMinutes(),
    };
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const d = new Date();
      setClockTick({
        todayStr: getLocalDateStr(d),
        nowMin: d.getHours() * 60 + d.getMinutes(),
      });
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const { todayStr, nowMin } = clockTick;
  const [daysBefore, setDaysBefore] = useState(3);
  const [daysAfter, setDaysAfter] = useState(7);
  const containerRef = useRef<HTMLDivElement>(null);
  const initialScrolledRef = useRef(false);

  useEffect(() => {
    const delta = diffDays(todayStr, focusDate);
    if (delta < -daysBefore) {
      setDaysBefore(Math.abs(delta) + 7);
    } else if (delta > daysAfter) {
      setDaysAfter(delta + 14);
    }
  }, [focusDate, todayStr, daysBefore, daysAfter]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const timer = window.setTimeout(() => {
      const target = container.querySelector<HTMLElement>(`[data-date="${focusDate}"]`);
      if (target) {
        target.scrollIntoView({
          behavior: initialScrolledRef.current ? "smooth" : "auto",
          block: "start",
        });
        initialScrolledRef.current = true;
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [focusDate, scrollTrigger]);

  const dayList = useMemo(() => {
    const total = daysBefore + daysAfter + 1;
    return Array.from({ length: total }, (_, idx) => addDays(todayStr, idx - daysBefore));
  }, [todayStr, daysBefore, daysAfter]);

  const eventsByDate = useMemo(() => {
    const syncedGoogleIds = new Set<string>();
    for (const t of todos) {
      if (t.googleEventId) syncedGoogleIds.add(t.googleEventId);
    }

    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      if (ev.rawEventId && syncedGoogleIds.has(ev.rawEventId)) continue;
      const d = extractLocalDateFromIso(ev.startIso);
      const arr = map.get(d) ?? [];
      arr.push(ev);
      map.set(d, arr);
    }
    return map;
  }, [events, todos]);

  const todosByDate = useMemo(() => {
    const map = new Map<string, TodoItem[]>();
    for (const t of todos) {
      const arr = map.get(t.date) ?? [];
      arr.push(t);
      map.set(t.date, arr);
    }
    return map;
  }, [todos]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    if (el.scrollTop < 48) {
      const prevHeight = el.scrollHeight;
      setDaysBefore((b) => b + 14);
      requestAnimationFrame(() => {
        if (containerRef.current) {
          containerRef.current.scrollTop += containerRef.current.scrollHeight - prevHeight;
        }
      });
    } else if (el.scrollHeight - el.scrollTop - el.clientHeight < 64) {
      setDaysAfter((a) => a + 14);
    }
  };

  const overdueCount = useMemo(
    () => todos.filter((t) => !t.completed && t.date < todayStr).length,
    [todos, todayStr]
  );

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto glass-scroll px-2.5 pb-2 space-y-0.5"
    >
      {overdueCount > 0 && (
        <div className="tx-card px-2.5 py-1.5 mb-1 flex items-center justify-between gap-2 text-[10.5px]">
          <span className="text-[var(--text-secondary)] truncate">
            {overdueCount} việc chưa xong
          </span>
          <button
            type="button"
            onClick={onRescheduleOverdue}
            className="text-[var(--accent)] font-semibold hover:underline shrink-0 cursor-pointer"
          >
            Dời sang hôm nay
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setDaysBefore((b) => b + 14)}
        className="w-full py-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] flex items-center justify-center gap-1 cursor-pointer"
      >
        <ChevronUp className="w-3 h-3" />
        <span>Ngày trước</span>
      </button>

      {dayList.map((dayStr) => (
        <ScheduleDayRow
          key={dayStr}
          dayStr={dayStr}
          isToday={dayStr === todayStr}
          isSelected={dayStr === focusDate}
          nowMin={nowMin}
          dayEvents={eventsByDate.get(dayStr) ?? EMPTY_EVENTS}
          dayTodos={todosByDate.get(dayStr) ?? EMPTY_TODOS}
          taskPalette={taskPalette}
          activePomodoroTaskId={activePomodoroTaskId}
          onSelectDate={onSelectDate}
          onToggleTodo={onToggleTodo}
          onEditTodo={onEditTodo}
          onEditGoogleEvent={onEditGoogleEvent}
          onCreateForDate={onCreateForDate}
          onFocusPomodoro={onFocusPomodoro}
        />
      ))}

      <button
        type="button"
        onClick={() => setDaysAfter((a) => a + 14)}
        className="w-full py-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] flex items-center justify-center gap-1 cursor-pointer"
      >
        <ChevronDown className="w-3 h-3" />
        <span>Ngày tiếp theo</span>
      </button>
    </div>
  );
}
