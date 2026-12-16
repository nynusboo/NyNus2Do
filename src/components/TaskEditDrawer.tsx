import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Timer, Trash2, X } from "lucide-react";
import type { CalendarEvent, RepeatRule, TaskPalette, TodoItem } from "../types";
import {
  addDays,
  addMinutesToTime,
  extractLocalDateFromIso,
  extractLocalTimeFromIso,
  getLocalDateStr,
  getSmartDefaultTimeRange,
} from "../utils/date";
import { TASK_PALETTES } from "../utils/palettes";

interface TaskEditDrawerProps {
  open: boolean;
  todo: TodoItem | null;
  googleEvent?: CalendarEvent | null;
  initialDate: string;
  initialTitle?: string;
  taskPalette: TaskPalette;
  hasGoogleOAuthAccount: boolean;
  autoSyncGoogle: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    date: string;
    time?: string;
    endTime?: string;
    allDay?: boolean;
    repeat?: RepeatRule;
    color?: string;
    notes?: string;
    syncToGoogle?: boolean;
  }) => void;
  onSave: (id: string, patch: Partial<TodoItem>, syncToGoogle?: boolean) => void;
  onDelete: (id: string) => void;
  onSaveGoogleEvent?: (
    event: CalendarEvent,
    patch: {
      title: string;
      notes?: string;
      date: string;
      time?: string;
      endTime?: string;
      allDay: boolean;
    }
  ) => void;
  onDeleteGoogleEvent?: (event: CalendarEvent) => void;
  onFocusPomodoro: (id: string, title: string) => void;
}

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function formatShortDateLabel(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

export function TaskEditDrawer({
  open,
  todo,
  googleEvent = null,
  initialDate,
  initialTitle = "",
  taskPalette,
  hasGoogleOAuthAccount,
  autoSyncGoogle,
  onClose,
  onCreate,
  onSave,
  onDelete,
  onSaveGoogleEvent,
  onDeleteGoogleEvent,
  onFocusPomodoro,
}: TaskEditDrawerProps) {
  const todayStr = getLocalDateStr();
  const tomorrowStr = addDays(todayStr, 1);
  const dayAfterStr = addDays(todayStr, 2);
  const smartRange = useMemo(() => getSmartDefaultTimeRange(), []);

  const isGoogleEdit = Boolean(googleEvent);
  const initialBaseDate = googleEvent
    ? extractLocalDateFromIso(googleEvent.startIso)
    : todo
      ? todo.date
      : initialDate || todayStr;
  const initialAllDay = googleEvent
    ? googleEvent.allDay
    : todo
      ? (todo.allDay ?? !todo.time)
      : false;
  const initialStart = googleEvent
    ? googleEvent.allDay
      ? smartRange.start
      : extractLocalTimeFromIso(googleEvent.startIso)
    : todo?.time || smartRange.start;
  const initialEnd = googleEvent
    ? googleEvent.allDay
      ? addMinutesToTime(smartRange.start, 60)
      : extractLocalTimeFromIso(googleEvent.endIso)
    : todo?.endTime || addMinutesToTime(initialStart, 60);

  const [title, setTitle] = useState(
    googleEvent ? googleEvent.title : todo ? todo.title : initialTitle
  );
  const [notes, setNotes] = useState(todo?.notes ?? "");
  const [date, setDate] = useState(initialBaseDate);
  const [allDay, setAllDay] = useState(initialAllDay);
  const [startTime, setStartTime] = useState(initialStart);
  const [endTime, setEndTime] = useState(initialEnd);
  const [repeat, setRepeat] = useState<RepeatRule>(todo?.repeat ?? "none");
  const [color, setColor] = useState<string>(todo?.color ?? "");
  const [syncToGoogle, setSyncToGoogle] = useState(
    todo ? Boolean(todo.googleEventId) : autoSyncGoogle
  );
  const [showCalendarGrid, setShowCalendarGrid] = useState(false);

  const parsedInit = new Date(initialBaseDate + "T00:00:00");
  const [calYear, setCalYear] = useState(() =>
    Number.isNaN(parsedInit.getTime()) ? new Date().getFullYear() : parsedInit.getFullYear()
  );
  const [calMonth, setCalMonth] = useState(() =>
    Number.isNaN(parsedInit.getTime()) ? new Date().getMonth() : parsedInit.getMonth()
  );

  const calendarCells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const gridStart = new Date(calYear, calMonth, 1 - startOffset);
    return Array.from({ length: 35 }, (_, i) => {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      return {
        dateStr: getLocalDateStr(dt),
        dayNum: dt.getDate(),
        inMonth: dt.getMonth() === calMonth,
      };
    });
  }, [calYear, calMonth]);

  if (!open) return null;

  const isCreate = !todo && !googleEvent;
  const paletteColors = TASK_PALETTES[taskPalette]?.colors ?? TASK_PALETTES.warm.colors;
  const isPresetDate = date === todayStr || date === tomorrowStr || date === dayAfterStr;

  const handleStartTimeChange = (nextStart: string) => {
    setStartTime(nextStart);
    if (nextStart && (!endTime || endTime <= nextStart)) {
      setEndTime(addMinutesToTime(nextStart, 60));
    }
  };

  const applyDurationPreset = (minutes: number) => {
    const base = startTime || smartRange.start;
    if (!startTime) setStartTime(base);
    setEndTime(addMinutesToTime(base, minutes));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    const finalStart = allDay ? undefined : startTime || undefined;
    const finalEnd =
      allDay || !finalStart
        ? undefined
        : endTime && endTime > finalStart
          ? endTime
          : addMinutesToTime(finalStart, 60);

    if (googleEvent && onSaveGoogleEvent) {
      onSaveGoogleEvent(googleEvent, {
        title: trimmed,
        notes: notes.trim() || undefined,
        date: date || todayStr,
        time: finalStart,
        endTime: finalEnd,
        allDay,
      });
    } else if (isCreate) {
      onCreate({
        title: trimmed,
        notes: notes.trim() || undefined,
        date: date || todayStr,
        time: finalStart,
        endTime: finalEnd,
        allDay,
        repeat,
        color: color || undefined,
        syncToGoogle: hasGoogleOAuthAccount ? syncToGoogle : false,
      });
    } else if (todo) {
      onSave(
        todo.id,
        {
          title: trimmed,
          notes: notes.trim() || undefined,
          date,
          time: finalStart,
          endTime: finalEnd,
          allDay,
          repeat: repeat === "none" ? undefined : repeat,
          color: color || undefined,
        },
        hasGoogleOAuthAccount ? syncToGoogle : undefined
      );
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 bg-black/45 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="tx-popover w-full max-w-[294px] max-h-[92vh] overflow-y-auto glass-scroll rounded-[20px] p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">
            {isGoogleEdit ? "Sửa sự kiện Google" : isCreate ? "Thêm công việc" : "Sửa công việc"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="liquid-pill w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tên công việc..."
          autoFocus
          className="w-full liquid-pill rounded-xl px-2.5 py-2 text-[13px] font-medium bg-transparent outline-none"
        />

        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ghi chú (tuỳ chọn)..."
          rows={2}
          className="w-full liquid-pill rounded-xl px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] bg-transparent outline-none resize-none"
        />

        {/* Fast Date Chips + Inline Collapsible Mini Calendar */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { key: todayStr, label: "Hôm nay" },
                { key: tomorrowStr, label: "Ngày mai" },
                { key: dayAfterStr, label: "Ngày kia" },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => {
                  setDate(chip.key);
                  setShowCalendarGrid(false);
                }}
                className={`liquid-pill h-6.5 px-1 rounded-lg text-[10px] font-medium truncate cursor-pointer ${
                  date === chip.key
                    ? "text-[var(--text-primary)] bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {chip.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowCalendarGrid((v) => !v)}
              className={`liquid-pill h-6.5 px-1 rounded-lg text-[10px] font-medium flex items-center justify-center gap-0.5 tabular-nums cursor-pointer ${
                !isPresetDate || showCalendarGrid
                  ? "text-[var(--text-primary)] bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <CalendarDays className="w-3 h-3 shrink-0" />
              <span>{formatShortDateLabel(date)}</span>
            </button>
          </div>

          {showCalendarGrid && (
            <div className="tx-card p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold">
                  Tháng {calMonth + 1}, {calYear}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      calMonth === 0
                        ? (setCalYear((y) => y - 1), setCalMonth(11))
                        : setCalMonth((m) => m - 1)
                    }
                    className="liquid-pill w-5 h-5 rounded-md flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      calMonth === 11
                        ? (setCalYear((y) => y + 1), setCalMonth(0))
                        : setCalMonth((m) => m + 1)
                    }
                    className="liquid-pill w-5 h-5 rounded-md flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-[var(--text-secondary)]">
                {WEEKDAY_HEADERS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {calendarCells.map((cell) => {
                  const selected = cell.dateStr === date;
                  const isToday = cell.dateStr === todayStr;
                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => {
                        setDate(cell.dateStr);
                        setShowCalendarGrid(false);
                      }}
                      className={`h-6 rounded-md text-[10.5px] tabular-nums cursor-pointer transition ${
                        selected
                          ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                          : isToday
                            ? "ring-1 ring-[var(--accent)] bg-[var(--accent-pill-bg)] font-semibold"
                            : cell.inMonth
                              ? "hover:bg-[var(--glass-surface-hover)] text-[var(--text-primary)]"
                              : "text-[var(--text-muted)] opacity-40"
                      }`}
                    >
                      {cell.dayNum}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* All-day Switch + Start/End Time */}
        <div className="tx-card p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Nguyên ngày
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={allDay}
              data-checked={allDay}
              onClick={() => setAllDay((v) => !v)}
              className="tx-switch"
            >
              <span className="tx-switch__thumb" />
            </button>
          </div>

          {!allDay && (
            <div className="space-y-1.5 pt-1 border-t border-[var(--glass-line)]">
              <div className="flex items-center gap-1.5">
                <div className="flex-1">
                  <span className="block text-[9.5px] text-[var(--text-muted)] mb-0.5">Bắt đầu</span>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => handleStartTimeChange(e.target.value)}
                    className="w-full liquid-pill rounded-lg px-2 py-1 text-[11.5px] bg-transparent outline-none tabular-nums"
                  />
                </div>
                <span className="text-xs text-[var(--text-muted)] mt-3.5">→</span>
                <div className="flex-1">
                  <span className="block text-[9.5px] text-[var(--text-muted)] mb-0.5">Kết thúc</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full liquid-pill rounded-lg px-2 py-1 text-[11.5px] bg-transparent outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-1">
                <span className="text-[9.5px] text-[var(--text-muted)]">Nhanh:</span>
                <div className="flex items-center gap-1">
                  {[
                    { label: "+30p", mins: 30 },
                    { label: "+1g", mins: 60 },
                    { label: "+2g", mins: 120 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyDurationPreset(preset.mins)}
                      className="liquid-pill h-5 px-2 rounded-md text-[10px] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer tabular-nums"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Repeat + Color + 2-way Sync (for local todos) */}
        {!isGoogleEdit && (
          <>
            <div className="space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Lặp lại</span>
              <div className="tx-seg grid-cols-4">
                {(
                  [
                    { key: "none", label: "Không" },
                    { key: "daily", label: "Ngày" },
                    { key: "weekdays", label: "T2–T6" },
                    { key: "weekly", label: "Tuần" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    data-active={repeat === item.key}
                    onClick={() => setRepeat(item.key)}
                    className="tx-seg-item !h-6 !text-[10.5px] !px-1"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[var(--text-secondary)]">Màu thẻ</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setColor("")}
                  className={`px-2 h-5 rounded-full text-[10px] cursor-pointer transition ${
                    color === ""
                      ? "bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)] text-[var(--text-primary)]"
                      : "bg-[var(--glass-surface)] text-[var(--text-muted)]"
                  }`}
                >
                  Auto
                </button>
                {paletteColors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                      color === hex ? "scale-125 ring-2 ring-white/85" : ""
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {hasGoogleOAuthAccount && (
              <div className="flex items-center justify-between pt-0.5 border-t border-[var(--glass-line)]">
                <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                  <span>Đồng bộ Google Calendar</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={syncToGoogle}
                  data-checked={syncToGoogle}
                  onClick={() => setSyncToGoogle((v) => !v)}
                  className="tx-switch"
                >
                  <span className="tx-switch__thumb" />
                </button>
              </div>
            )}
          </>
        )}

        <div className="pt-0.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {isGoogleEdit && googleEvent && onDeleteGoogleEvent && (
              <button
                type="button"
                onClick={() => {
                  onDeleteGoogleEvent(googleEvent);
                  onClose();
                }}
                className="liquid-pill h-7 px-2.5 rounded-xl text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Xoá trên Google</span>
              </button>
            )}
            {!isCreate && !isGoogleEdit && todo && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(todo.id);
                    onClose();
                  }}
                  className="liquid-pill h-7 px-2.5 rounded-xl text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Xoá</span>
                </button>
                {!todo.completed && (
                  <button
                    type="button"
                    onClick={() => {
                      onFocusPomodoro(todo.id, todo.title);
                      onClose();
                    }}
                    className="liquid-pill h-7 px-2.5 rounded-xl text-[11px] text-[var(--accent)] flex items-center gap-1 cursor-pointer"
                  >
                    <Timer className="w-3 h-3" />
                    <span>Focus</span>
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={!title.trim()}
            className="h-7 px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-[11.5px] font-semibold hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
          >
            {isCreate ? "Thêm" : "Lưu"}
          </button>
        </div>
      </form>
    </div>
  );
}
