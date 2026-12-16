import { Pause, Play, RotateCcw, SkipForward, X } from "lucide-react";
import type { PomodoroPhase, TodoItem } from "../types";

interface PomodoroPanelProps {
  phase: PomodoroPhase;
  secondsLeft: number;
  progress: number;
  running: boolean;
  completedSessions: number;
  linkedTaskId: string | null;
  linkedTaskTitle: string | null;
  pendingTodos: TodoItem[];
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  onToggleRun: () => void;
  onReset: () => void;
  onSkip: () => void;
  onSwitchPhase: (phase: PomodoroPhase) => void;
  onSelectTask: (id: string, title: string) => void;
  onClearLinkedTask: () => void;
  onChangeDurations: (patch: {
    pomodoroFocusMin?: number;
    pomodoroShortBreakMin?: number;
    pomodoroLongBreakMin?: number;
  }) => void;
}

const PHASE_LABELS: { key: PomodoroPhase; label: string }[] = [
  { key: "focus", label: "Tập trung" },
  { key: "shortBreak", label: "Nghỉ ngắn" },
  { key: "longBreak", label: "Nghỉ dài" },
];

export function PomodoroPanel({
  phase,
  secondsLeft,
  progress,
  running,
  completedSessions,
  linkedTaskId,
  linkedTaskTitle,
  pendingTodos,
  focusMin,
  shortBreakMin,
  longBreakMin,
  onToggleRun,
  onReset,
  onSkip,
  onSwitchPhase,
  onSelectTask,
  onClearLinkedTask,
  onChangeDurations,
}: PomodoroPanelProps) {
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  const ringColor =
    phase === "focus"
      ? "var(--pomo-focus)"
      : phase === "shortBreak"
        ? "var(--pomo-short)"
        : "var(--pomo-long)";

  return (
    <div className="flex-1 overflow-y-auto glass-scroll px-2.5 pb-2.5 flex flex-col gap-2">
      <div className="tx-seg grid-cols-3">
        {PHASE_LABELS.map((item) => (
          <button
            key={item.key}
            type="button"
            data-active={phase === item.key}
            onClick={() => onSwitchPhase(item.key)}
            className="tx-seg-item !h-7 !text-xs"
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="tx-card p-5 flex flex-col items-center justify-center gap-4">
        <div className="relative w-40 h-40 flex items-center justify-center">
          <svg className="w-40 h-40 -rotate-90" viewBox="0 0 148 148">
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.12"
              strokeWidth="6"
            />
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              className="transition-[stroke-dashoffset] duration-300"
            />
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className="text-[36px] font-semibold tracking-tight tabular-nums leading-none">
              {mins}:{secs}
            </span>
            <span className="mt-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
              Đã xong {completedSessions} phiên
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onReset}
            title="Đặt lại"
            className="liquid-pill h-9 w-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleRun}
            className="h-10 px-6 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:brightness-110 transition cursor-pointer"
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{running ? "Tạm dừng" : "Bắt đầu"}</span>
          </button>
          <button
            type="button"
            onClick={onSkip}
            title="Chuyển phiên tiếp theo"
            className="liquid-pill h-9 w-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Linked task selector */}
      <div className="tx-card p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>Việc đang làm</span>
          {linkedTaskTitle && (
            <button
              type="button"
              onClick={onClearLinkedTask}
              className="inline-flex items-center gap-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Bỏ gắn</span>
            </button>
          )}
        </div>
        <select
          value={linkedTaskId ?? ""}
          onChange={(e) => {
            const found = pendingTodos.find((t) => t.id === e.target.value);
            if (found) onSelectTask(found.id, found.title);
            else onClearLinkedTask();
          }}
          className="w-full liquid-pill rounded-xl px-2.5 py-1.5 text-xs bg-transparent outline-none"
        >
          <option value="" className="text-slate-900">
            — Chọn todo —
          </option>
          {pendingTodos.map((t) => (
            <option key={t.id} value={t.id} className="text-slate-900">
              {t.title}
            </option>
          ))}
        </select>
      </div>

      {/* Quick durations */}
      <div className="tx-card p-3 grid grid-cols-3 gap-2 text-center">
        <div>
          <span className="block text-[10px] text-[var(--text-muted)] mb-1">Tập trung (phút)</span>
          <input
            type="number"
            min={5}
            max={90}
            value={focusMin}
            onChange={(e) =>
              onChangeDurations({ pomodoroFocusMin: Math.max(5, Math.min(90, Number(e.target.value) || 25)) })
            }
            className="w-full liquid-pill rounded-lg py-1 text-center text-xs font-medium tabular-nums bg-transparent outline-none"
          />
        </div>
        <div>
          <span className="block text-[10px] text-[var(--text-muted)] mb-1">Nghỉ ngắn</span>
          <input
            type="number"
            min={1}
            max={30}
            value={shortBreakMin}
            onChange={(e) =>
              onChangeDurations({
                pomodoroShortBreakMin: Math.max(1, Math.min(30, Number(e.target.value) || 5)),
              })
            }
            className="w-full liquid-pill rounded-lg py-1 text-center text-xs font-medium tabular-nums bg-transparent outline-none"
          />
        </div>
        <div>
          <span className="block text-[10px] text-[var(--text-muted)] mb-1">Nghỉ dài</span>
          <input
            type="number"
            min={5}
            max={60}
            value={longBreakMin}
            onChange={(e) =>
              onChangeDurations({
                pomodoroLongBreakMin: Math.max(5, Math.min(60, Number(e.target.value) || 15)),
              })
            }
            className="w-full liquid-pill rounded-lg py-1 text-center text-xs font-medium tabular-nums bg-transparent outline-none"
          />
        </div>
      </div>
    </div>
  );
}
