import { memo, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Layers,
  Minus,
  Pin,
  SlidersHorizontal,
} from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  CalendarEvent,
  ColorPalette,
  GlassStyle,
  GlassTheme,
  PinMode,
  TaskPalette,
  TodoItem,
} from "../types";
import { extractLocalDateFromIso, getLocalDateStr } from "../utils/date";
import { TASK_PALETTES, resolveTodoColor } from "../utils/palettes";
import { isTauriRuntime } from "../hooks/useAppState";

interface TitleBarProps {
  pinMode: PinMode;
  onTogglePinMode: () => void;
  glassTheme: GlassTheme;
  glassStyle: GlassStyle;
  glassOpacity: number;
  colorPalette: ColorPalette;
  taskPalette: TaskPalette;
  reminderMinutes: number;
  onChangeReminderMinutes: (mins: number) => void;
  onUpdateGlass: (patch: {
    theme?: GlassTheme;
    style?: GlassStyle;
    opacity?: number;
    palette?: ColorPalette;
    taskPalette?: TaskPalette;
  }) => void;
  connectedAccountsCount: number;
  syncing: boolean;
  onOpenCalendarModal: () => void;
  selectedDate: string;
  onPickDate: (date: string) => void;
  onJumpToday: () => void;
  todos: TodoItem[];
  events: CalendarEvent[];
}

function GoogleGIcon() {
  return (
    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

const OPACITY_PRESETS = [
  { label: "Trong veo", value: 4 },
  { label: "Cân bằng", value: 12 },
  { label: "Rõ chữ", value: 36 },
];

const PALETTE_OPTIONS: { key: ColorPalette; label: string; swatch: string }[] = [
  { key: "ochre", label: "Vàng đất", swatch: "#D9A441" },
  { key: "terracotta", label: "Đất nung", swatch: "#E07A5F" },
  { key: "sage", label: "Rêu ấm", swatch: "#84A98C" },
  { key: "rosewood", label: "Gỗ hồng", swatch: "#D48A94" },
  { key: "slate", label: "Xanh khói", swatch: "#6EB5E5" },
];

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export const TitleBar = memo(function TitleBar({
  pinMode,
  onTogglePinMode,
  glassTheme,
  glassStyle,
  glassOpacity,
  colorPalette,
  taskPalette,
  reminderMinutes,
  onChangeReminderMinutes,
  onUpdateGlass,
  connectedAccountsCount,
  syncing,
  onOpenCalendarModal,
  selectedDate,
  onPickDate,
  onJumpToday,
  todos,
  events,
}: TitleBarProps) {
  const [openMenu, setOpenMenu] = useState<"none" | "settings" | "calendar">("none");
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const controlsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenu !== "settings" || !isTauriRuntime()) return;
    invoke<boolean>("get_autostart_enabled")
      .then(setAutostartEnabled)
      .catch(() => {});
  }, [openMenu]);

  const handleToggleAutostart = () => {
    if (!isTauriRuntime()) return;
    const next = !autostartEnabled;
    invoke<boolean>("set_autostart_enabled", { enabled: next })
      .then(setAutostartEnabled)
      .catch(() => {});
  };

  const shortcutHint =
    typeof navigator !== "undefined" && /Mac/i.test(navigator.platform)
      ? "⌘⇧Space Ẩn/hiện · ⌘⇧N Thêm nhanh"
      : "Ctrl+Shift+Space · Ctrl+Shift+N";

  const now = new Date();
  const todayStr = getLocalDateStr(now);
  const initialDate = new Date(selectedDate + "T00:00:00");
  const [viewYear, setViewYear] = useState(() =>
    Number.isNaN(initialDate.getTime()) ? now.getFullYear() : initialDate.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState(() =>
    Number.isNaN(initialDate.getTime()) ? now.getMonth() : initialDate.getMonth()
  );

  useEffect(() => {
    if (openMenu === "none") return;
    function handleOutsideClick(e: MouseEvent) {
      if (controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
        setOpenMenu("none");
      }
    }
    window.addEventListener("mousedown", handleOutsideClick);
    return () => window.removeEventListener("mousedown", handleOutsideClick);
  }, [openMenu]);

  const calendarCells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);
    return Array.from({ length: 42 }, (_, i) => {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      return {
        dateStr: getLocalDateStr(dt),
        dayNum: dt.getDate(),
        inMonth: dt.getMonth() === viewMonth,
      };
    });
  }, [viewYear, viewMonth]);

  const dotsByDate = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const ev of events) {
      const d = extractLocalDateFromIso(ev.startIso);
      const arr = map.get(d) ?? [];
      if (!arr.includes(ev.accountColor)) arr.push(ev.accountColor);
      map.set(d, arr);
    }
    for (const t of todos) {
      if (t.completed) continue;
      const c = resolveTodoColor(t, taskPalette);
      const arr = map.get(t.date) ?? [];
      if (!arr.includes(c)) arr.push(c);
      map.set(t.date, arr);
    }
    return map;
  }, [events, todos, taskPalette]);

  const handleHide = () => {
    if (isTauriRuntime()) {
      getCurrentWindow().hide().catch(() => {});
    }
  };

  const toggleCalendarPopover = () => {
    if (openMenu === "calendar") {
      setOpenMenu("none");
      return;
    }
    const sel = new Date(selectedDate + "T00:00:00");
    if (!Number.isNaN(sel.getTime())) {
      setViewYear(sel.getFullYear());
      setViewMonth(sel.getMonth());
    }
    setOpenMenu("calendar");
  };

  return (
    <header
      data-tauri-drag-region
      className="relative flex items-center justify-between px-2.5 pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing"
    >
      <div
        data-tauri-drag-region
        onMouseDown={() => {
          if (isTauriRuntime()) getCurrentWindow().setFocus().catch(() => {});
        }}
        title="Nhấn để mở tương tác / kéo để di chuyển"
        className="flex items-center gap-1.5 min-w-0 px-1 -ml-1 py-0.5 rounded-lg hover:bg-[var(--glass-surface-hover)] transition cursor-pointer"
      >
        <img
          data-tauri-drag-region
          src="/favicon.png"
          alt="NyNus2Do"
          className="w-5.5 h-5.5 object-contain shrink-0"
        />
        <span data-tauri-drag-region className="text-[12.5px] font-semibold tracking-tight truncate">
          NyNus2Do
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0" ref={controlsRef}>
        <button
          type="button"
          onClick={toggleCalendarPopover}
          onDoubleClick={() => {
            setOpenMenu("none");
            onJumpToday();
          }}
          title="Chọn ngày trên lịch (nhấn đúp để về hôm nay)"
          className={`liquid-pill h-7 w-7 rounded-full flex items-center justify-center cursor-pointer ${
            openMenu === "calendar"
              ? "text-[var(--accent)] bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
              : "text-[var(--text-secondary)]"
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onTogglePinMode}
          title={pinMode === "floating" ? "Đang Luôn nổi (bấm để ghim Desktop)" : "Đang ghim Desktop (bấm để Luôn nổi)"}
          className={`liquid-pill h-7 w-7 rounded-full flex items-center justify-center cursor-pointer ${
            pinMode === "floating"
              ? "text-[var(--accent)] bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
              : "text-[var(--text-secondary)]"
          }`}
        >
          {pinMode === "floating" ? <Pin className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === "settings" ? "none" : "settings"))}
          title="Cài đặt màu sắc & độ mờ"
          className={`liquid-pill h-7 w-7 rounded-full flex items-center justify-center cursor-pointer ${
            openMenu === "settings"
              ? "text-[var(--accent)] bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
              : "text-[var(--text-secondary)]"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenCalendarModal}
          title="Google Calendar"
          className="liquid-pill relative h-7 w-7 rounded-full flex items-center justify-center cursor-pointer"
        >
          <GoogleGIcon />
          {(syncing || connectedAccountsCount > 0) && (
            <span
              className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--accent)] ${
                syncing ? "animate-pulse" : ""
              }`}
            />
          )}
        </button>

        <button
          type="button"
          onClick={handleHide}
          title="Ẩn xuống khay"
          className="liquid-pill h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        {/* Header Month Picker Popover */}
        {openMenu === "calendar" && (
          <div className="tx-popover absolute right-2.5 top-11 z-40 w-[274px] max-w-[calc(100vw-20px)] rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                Tháng {viewMonth + 1}, {viewYear}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setViewYear(now.getFullYear());
                    setViewMonth(now.getMonth());
                    onPickDate(todayStr);
                    setOpenMenu("none");
                  }}
                  className="liquid-pill h-5.5 px-2 rounded-md text-[10px] font-medium text-[var(--accent)] cursor-pointer"
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() =>
                    viewMonth === 0
                      ? (setViewYear((y) => y - 1), setViewMonth(11))
                      : setViewMonth((m) => m - 1)
                  }
                  className="liquid-pill w-5.5 h-5.5 rounded-md flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    viewMonth === 11
                      ? (setViewYear((y) => y + 1), setViewMonth(0))
                      : setViewMonth((m) => m + 1)
                  }
                  className="liquid-pill w-5.5 h-5.5 rounded-md flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 text-center text-[11.5px] font-semibold text-[var(--text-secondary)]">
              {WEEKDAY_HEADERS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {calendarCells.map((cell) => {
                const isSelected = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === todayStr;
                const dots = dotsByDate.get(cell.dateStr) ?? [];
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => {
                      onPickDate(cell.dateStr);
                      setOpenMenu("none");
                    }}
                    className={`h-8 rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
                      isSelected
                        ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                        : isToday
                          ? "ring-1 ring-[var(--accent)] bg-[var(--accent-pill-bg)] font-semibold"
                          : cell.inMonth
                            ? "hover:bg-[var(--glass-surface-hover)] text-[var(--text-primary)]"
                            : "text-[var(--text-muted)] opacity-40"
                    }`}
                  >
                    <span className="text-[11px] leading-none tabular-nums">{cell.dayNum}</span>
                    <span className="h-1 flex items-center justify-center gap-0.5">
                      {dots.slice(0, 3).map((c, idx) => (
                        <span
                          key={idx}
                          className="w-1 h-1 rounded-full"
                          style={{ backgroundColor: isSelected ? "currentColor" : c }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Settings / Appearance & Task Palette Popover */}
        {openMenu === "settings" && (
          <div className="tx-popover absolute right-2.5 top-11 z-40 w-[274px] max-w-[calc(100vw-20px)] rounded-2xl p-3 space-y-2.5 max-h-[82vh] overflow-y-auto glass-scroll">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Bảng màu giao diện</span>
                <span className="text-[10.5px] text-[var(--accent)] font-medium">
                  {PALETTE_OPTIONS.find((p) => p.key === colorPalette)?.label}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {PALETTE_OPTIONS.map((p) => {
                  const active = colorPalette === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => onUpdateGlass({ palette: p.key })}
                      className={`py-1.5 px-1 rounded-xl flex flex-col items-center gap-1 cursor-pointer transition ${
                        active
                          ? "bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
                          : "bg-[var(--glass-surface)] hover:bg-[var(--glass-surface-hover)]"
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shadow-sm"
                        style={{ backgroundColor: p.swatch }}
                      />
                      <span className="text-[9px] leading-none text-[var(--text-secondary)] truncate max-w-full">
                        {p.label.split(" ")[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Bảng màu nhiệm vụ</span>
                <span className="text-[10.5px] text-[var(--accent)] font-medium">
                  {TASK_PALETTES[taskPalette]?.label}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(Object.keys(TASK_PALETTES) as TaskPalette[]).map((key) => {
                  const item = TASK_PALETTES[key];
                  const active = taskPalette === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onUpdateGlass({ taskPalette: key })}
                      className={`px-2 py-1.5 rounded-xl flex items-center justify-between gap-1.5 cursor-pointer transition ${
                        active
                          ? "bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
                          : "bg-[var(--glass-surface)] hover:bg-[var(--glass-surface-hover)]"
                      }`}
                    >
                      <span className="text-[10.5px] font-medium truncate">{item.label}</span>
                      <span className="flex items-center gap-0.5 shrink-0">
                        {item.colors.slice(0, 3).map((hex) => (
                          <span
                            key={hex}
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Độ rõ khi nhấn</span>
                <span className="tabular-nums text-[10.5px]">{glassOpacity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={75}
                value={glassOpacity}
                onChange={(e) => onUpdateGlass({ opacity: Number(e.target.value) })}
                className="tx-slider"
              />
              <div className="grid grid-cols-3 gap-1 pt-0.5">
                {OPACITY_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdateGlass({ opacity: preset.value })}
                    className={`py-0.5 rounded-lg text-[10px] font-medium cursor-pointer transition ${
                      Math.abs(glassOpacity - preset.value) <= 3
                        ? "bg-[var(--accent-pill-bg)] text-[var(--text-primary)] ring-1 ring-[var(--accent)]"
                        : "bg-[var(--glass-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Độ mờ kính (Glass)</span>
              <div className="tx-seg grid-cols-3">
                {(
                  [
                    { key: "clear", label: "Clear" },
                    { key: "widgets", label: "Widget" },
                    { key: "regular", label: "Regular" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    data-active={glassStyle === item.key}
                    onClick={() => onUpdateGlass({ style: item.key })}
                    className="tx-seg-item !h-6 !text-[10.5px] !px-1"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Tông</span>
              <div className="tx-seg grid-cols-2">
                <button
                  type="button"
                  data-active={glassTheme === "dark"}
                  onClick={() => onUpdateGlass({ theme: "dark" })}
                  className="tx-seg-item !h-6 !text-[10.5px]"
                >
                  Tối
                </button>
                <button
                  type="button"
                  data-active={glassTheme === "light"}
                  onClick={() => onUpdateGlass({ theme: "light" })}
                  className="tx-seg-item !h-6 !text-[10.5px]"
                >
                  Sáng
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-[var(--text-secondary)]">Nhắc trước giờ hẹn</span>
              <div className="tx-seg grid-cols-4">
                {[
                  { value: 0, label: "Tắt" },
                  { value: 5, label: "5p" },
                  { value: 10, label: "10p" },
                  { value: 15, label: "15p" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    data-active={reminderMinutes === opt.value}
                    onClick={() => onChangeReminderMinutes(opt.value)}
                    className="tx-seg-item !h-6 !text-[10.5px] !px-1 tabular-nums"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1 border-t border-[var(--glass-line)] flex items-center justify-between">
              <span className="text-[11px] font-medium">Luôn nổi</span>
              <button
                type="button"
                role="switch"
                aria-checked={pinMode === "floating"}
                data-checked={pinMode === "floating"}
                onClick={onTogglePinMode}
                className="tx-switch"
              >
                <span className="tx-switch__thumb" />
              </button>
            </div>

            {isTauriRuntime() && (
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium">Tự mở cùng máy</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autostartEnabled}
                  data-checked={autostartEnabled}
                  onClick={handleToggleAutostart}
                  className="tx-switch"
                >
                  <span className="tx-switch__thumb" />
                </button>
              </div>
            )}

            <p className="pt-1 border-t border-[var(--glass-line)] text-[9.5px] text-[var(--text-muted)] text-center">
              {shortcutHint}
            </p>
          </div>
        )}
      </div>
    </header>
  );
});
