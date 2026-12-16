import { type RefObject, useMemo, useState } from "react";
import { CalendarPlus, Plus } from "lucide-react";
import type { RepeatRule } from "../types";
import { addDays, getLocalDateStr } from "../utils/date";
import { parseQuickTodoInput } from "../utils/quickParse";

interface QuickAddBarProps {
  defaultDate?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onAdd: (input: {
    title: string;
    date: string;
    time?: string;
    endTime?: string;
    allDay?: boolean;
    repeat?: RepeatRule;
  }) => void;
  onOpenPopup: (draftTitle: string) => void;
}

const REPEAT_SHORT: Record<RepeatRule, string> = {
  none: "",
  daily: "Hàng ngày",
  weekdays: "T2–T6",
  weekly: "Hàng tuần",
};

function formatQuickDateBadge(dateStr: string): string {
  const today = getLocalDateStr();
  if (dateStr === today) return "Hôm nay";
  if (dateStr === addDays(today, 1)) return "Ngày mai";
  if (dateStr === addDays(today, 2)) return "Ngày kia";
  const parts = dateStr.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateStr;
}

export function QuickAddBar({ defaultDate, inputRef, onAdd, onOpenPopup }: QuickAddBarProps) {
  const [title, setTitle] = useState("");
  const baseDate = defaultDate || getLocalDateStr();

  const parsed = useMemo(() => {
    if (!title.trim()) return null;
    return parseQuickTodoInput(title, baseDate);
  }, [title, baseDate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed || !title.trim()) {
      onOpenPopup("");
      return;
    }
    onAdd({
      title: parsed.title,
      date: parsed.date,
      time: parsed.time,
      endTime: parsed.endTime,
      allDay: parsed.allDay,
      repeat: parsed.repeat,
    });
    setTitle("");
  };

  const previewParts: string[] = [];
  if (parsed?.hasParsedMeta) {
    if (parsed.date !== baseDate) {
      previewParts.push(formatQuickDateBadge(parsed.date));
    }
    if (parsed.time) {
      previewParts.push(parsed.endTime ? `${parsed.time}–${parsed.endTime}` : parsed.time);
    }
    if (parsed.repeat !== "none") {
      previewParts.push(REPEAT_SHORT[parsed.repeat]);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="px-2.5 pt-1.5 pb-2.5 border-t border-[var(--glass-line)] space-y-1"
    >
      {previewParts.length > 0 && (
        <div className="px-1 flex items-center gap-1 text-[10px] text-[var(--accent)] font-medium truncate">
          <span className="truncate">{parsed?.title}</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="tabular-nums shrink-0">{previewParts.join(" · ")}</span>
        </div>
      )}

      <div className="tx-card !rounded-[14px] px-1.5 py-1 flex items-center gap-1">
        <input
          ref={inputRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Thêm việc... (vd: Họp 14h mai)"
          className="flex-1 bg-transparent px-2 py-0.5 text-[12px] outline-none placeholder:text-[var(--text-muted)]"
        />
        <button
          type="button"
          onClick={() => {
            onOpenPopup(title);
            setTitle("");
          }}
          title="Thêm chi tiết (ngày, giờ, lặp lại)"
          className="liquid-pill h-6.5 w-6.5 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer shrink-0"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
        </button>
        <button
          type="submit"
          aria-label="Thêm việc"
          className="h-6.5 w-6.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center hover:brightness-110 transition cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
        </button>
      </div>
    </form>
  );
}
