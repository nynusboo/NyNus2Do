import { Calendar, Minimize2, StickyNote, Timer } from "lucide-react";
import type { AppMode } from "../types";

interface ViewTabsProps {
  mode: AppMode;
  onChangeMode: (mode: AppMode) => void;
  onJumpToday: () => void;
  onEnterMiniMode: () => void;
  pomodoroRunning: boolean;
  pomodoroSecondsLeft: number;
}

export function ViewTabs({
  mode,
  onChangeMode,
  onJumpToday,
  onEnterMiniMode,
  pomodoroRunning,
  pomodoroSecondsLeft,
}: ViewTabsProps) {
  const mins = String(Math.floor(pomodoroSecondsLeft / 60)).padStart(2, "0");
  const secs = String(pomodoroSecondsLeft % 60).padStart(2, "0");

  return (
    <div className="px-2.5 pb-1.5 flex items-center gap-1.5">
      <div className="tx-seg grid-cols-3 flex-1">
        <button
          type="button"
          data-active={mode === "calendar"}
          onClick={() => onChangeMode("calendar")}
          onDoubleClick={onJumpToday}
          title="Lịch (nhấn đúp để về hôm nay)"
          aria-label="Lịch"
          className="tx-seg-item !h-7"
        >
          <Calendar className="w-4 h-4" />
        </button>
        <button
          type="button"
          data-active={mode === "notes"}
          onClick={() => onChangeMode("notes")}
          title="Ghi chú"
          aria-label="Ghi chú"
          className="tx-seg-item !h-7"
        >
          <StickyNote className="w-4 h-4" />
        </button>
        <button
          type="button"
          data-active={mode === "pomodoro"}
          onClick={() => onChangeMode("pomodoro")}
          title="Pomodoro"
          aria-label="Pomodoro"
          className="tx-seg-item !h-7"
        >
          <Timer className={`w-4 h-4 ${pomodoroRunning ? "text-[var(--accent)]" : ""}`} />
          {pomodoroRunning && (
            <span className="tabular-nums text-[10px] px-1 rounded-full bg-[var(--accent-pill-bg)] text-[var(--text-primary)]">
              {mins}:{secs}
            </span>
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={onEnterMiniMode}
        title="Thu gọn Mini"
        aria-label="Thu gọn Mini"
        className="liquid-pill h-8 w-8 rounded-[12px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer shrink-0"
      >
        <Minimize2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
