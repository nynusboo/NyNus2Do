import { useMemo, useState } from "react";
import { ArrowLeft, Pin, Plus, Search, StickyNote, Trash2, X } from "lucide-react";
import type { NoteItem, TaskPalette } from "../types";
import { TASK_PALETTES } from "../utils/palettes";

interface NotesPanelProps {
  notes: NoteItem[];
  taskPalette: TaskPalette;
  onAddNote: (input?: { title?: string; content?: string; color?: string }) => NoteItem;
  onUpdateNote: (
    id: string,
    patch: Partial<Pick<NoteItem, "title" | "content" | "color" | "pinned">>
  ) => void;
  onTogglePin: (id: string) => void;
  onDeleteNote: (id: string) => void;
}

function resolveNoteColor(note: NoteItem, paletteKey: TaskPalette): string {
  if (note.color && note.color.trim().length > 0) return note.color;
  const palette = TASK_PALETTES[paletteKey] ?? TASK_PALETTES.warm;
  if (palette.colors.length === 0) return "#D9A441";
  let hash = 0;
  for (let i = 0; i < note.id.length; i++) {
    hash = (hash * 31 + note.id.charCodeAt(i)) >>> 0;
  }
  return palette.colors[hash % palette.colors.length];
}

function formatNoteTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (sameDay) {
    return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
  }
  return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

export function NotesPanel({
  notes,
  taskPalette,
  onAddNote,
  onUpdateNote,
  onTogglePin,
  onDeleteNote,
}: NotesPanelProps) {
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [search, setSearch] = useState("");

  const activeNote = useMemo(
    () => (activeNoteId ? notes.find((n) => n.id === activeNoteId) ?? null : null),
    [notes, activeNoteId]
  );

  const sortedNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? notes.filter(
          (n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
        )
      : notes;
    return [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [notes, search]);

  const paletteColors = TASK_PALETTES[taskPalette]?.colors ?? TASK_PALETTES.warm.colors;

  if (activeNote) {
    const noteColor = resolveNoteColor(activeNote, taskPalette);
    return (
      <div className="flex-1 flex flex-col min-h-0 px-2.5 pb-2.5 gap-2">
        {/* Editor top toolbar */}
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setActiveNoteId(null)}
            title="Quay lại danh sách"
            className="liquid-pill h-7 px-2 rounded-xl flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Tất cả</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onUpdateNote(activeNote.id, { color: "" })}
              title="Màu tự động"
              className={`px-1.5 h-5 rounded-full text-[9.5px] cursor-pointer transition ${
                !activeNote.color
                  ? "bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)] text-[var(--text-primary)]"
                  : "bg-[var(--glass-surface)] text-[var(--text-muted)]"
              }`}
            >
              Auto
            </button>
            {paletteColors.slice(0, 5).map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdateNote(activeNote.id, { color: hex })}
                className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                  activeNote.color === hex ? "scale-125 ring-1 ring-white/85" : ""
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onTogglePin(activeNote.id)}
              title={activeNote.pinned ? "Bỏ ghim" : "Ghim lên đầu"}
              className={`liquid-pill h-7 w-7 rounded-full flex items-center justify-center cursor-pointer ${
                activeNote.pinned
                  ? "text-[var(--accent)] bg-[var(--accent-pill-bg)] ring-1 ring-[var(--accent)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteNote(activeNote.id);
                setActiveNoteId(null);
              }}
              title="Xoá ghi chú"
              className="liquid-pill h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Editor body */}
        <div
          className="flex-1 min-h-0 rounded-2xl p-2.5 flex flex-col gap-1.5 border-l-[3px]"
          style={{
            borderLeftColor: noteColor,
            backgroundColor: `color-mix(in srgb, ${noteColor} var(--card-tint-pct, 16%), var(--card-base, transparent))`,
            boxShadow: "inset 0 0 0 0.5px rgba(255,255,255,0.08)",
          }}
        >
          <input
            type="text"
            value={activeNote.title}
            onChange={(e) => onUpdateNote(activeNote.id, { title: e.target.value })}
            placeholder="Tiêu đề ghi chú..."
            className="w-full bg-transparent text-[13px] font-semibold outline-none placeholder:text-[var(--text-muted)] pb-1 border-b border-[var(--glass-line)]"
          />
          <textarea
            value={activeNote.content}
            onChange={(e) => onUpdateNote(activeNote.id, { content: e.target.value })}
            placeholder="Viết ghi chú nhanh tại đây..."
            autoFocus
            className="flex-1 min-h-0 w-full bg-transparent text-[12px] leading-relaxed text-[var(--text-primary)] outline-none resize-none glass-scroll placeholder:text-[var(--text-muted)]"
          />
          <div className="pt-1 border-t border-[var(--glass-line)] flex items-center justify-between text-[9.5px] text-[var(--text-muted)] tabular-nums">
            <span>{activeNote.content.length} ký tự</span>
            <span>Lưu lúc {formatNoteTime(activeNote.updatedAt)}</span>
          </div>
        </div>
      </div>
    );
  }

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    const created = onAddNote({ title: trimmed });
    setQuickTitle("");
    if (!trimmed) {
      setActiveNoteId(created.id);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto glass-scroll px-2.5 pb-2 space-y-1.5">
        {notes.length >= 4 && (
          <div className="tx-card !rounded-xl px-2 py-1 flex items-center gap-1.5">
            <Search className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm ghi chú..."
              className="flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-[var(--text-muted)]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {sortedNotes.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center gap-2 text-center px-4">
            <StickyNote className="w-6 h-6 text-[var(--text-muted)]/60" />
            <p className="text-[11.5px] text-[var(--text-muted)]">
              {search ? "Không tìm thấy ghi chú phù hợp" : "Chưa có ghi chú nào"}
            </p>
            {!search && (
              <button
                type="button"
                onClick={() => {
                  const created = onAddNote();
                  setActiveNoteId(created.id);
                }}
                className="liquid-pill h-7 px-3 rounded-xl text-[11px] font-medium text-[var(--accent)] flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo ghi chú mới</span>
              </button>
            )}
          </div>
        ) : (
          sortedNotes.map((note) => {
            const noteColor = resolveNoteColor(note, taskPalette);
            const firstContentLine = note.content.trim().split("\n")[0] || "";
            const displayTitle = note.title.trim() || firstContentLine || "Ghi chú mới";
            const previewText = note.title.trim()
              ? note.content.trim()
              : note.content.trim().split("\n").slice(1).join(" ").trim();

            return (
              <div
                key={note.id}
                onClick={() => setActiveNoteId(note.id)}
                className="group/note rounded-xl px-2.5 py-2 flex items-start gap-2 border-l-[3px] cursor-pointer hover:brightness-110 transition"
                style={{
                  borderLeftColor: noteColor,
                  backgroundColor: `color-mix(in srgb, ${noteColor} var(--card-tint-pct, 20%), var(--card-base, transparent))`,
                  boxShadow: "inset 0 0 0 0.5px rgba(255,255,255,0.08)",
                }}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    {note.pinned && (
                      <Pin className="w-2.5 h-2.5 text-[var(--accent)] shrink-0" />
                    )}
                    <p className="text-[12px] font-semibold truncate">{displayTitle}</p>
                  </div>
                  {previewText && (
                    <p className="mt-0.5 text-[10.5px] text-[var(--text-secondary)] line-clamp-2 break-words">
                      {previewText}
                    </p>
                  )}
                  <p className="mt-1 text-[9.5px] text-[var(--text-muted)] tabular-nums">
                    {formatNoteTime(note.updatedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-0.5 opacity-0 group-hover/note:opacity-100 transition shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePin(note.id);
                    }}
                    title={note.pinned ? "Bỏ ghim" : "Ghim lên đầu"}
                    className={`w-5.5 h-5.5 rounded-full flex items-center justify-center cursor-pointer ${
                      note.pinned
                        ? "text-[var(--accent)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteNote(note.id);
                    }}
                    title="Xoá"
                    className="w-5.5 h-5.5 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleQuickCreate}
        className="px-2.5 pt-1.5 pb-2.5 border-t border-[var(--glass-line)]"
      >
        <div className="tx-card !rounded-[14px] px-1.5 py-1 flex items-center gap-1">
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Thêm ghi chú nhanh..."
            className="flex-1 bg-transparent px-2 py-0.5 text-[12px] outline-none placeholder:text-[var(--text-muted)]"
          />
          <button
            type="submit"
            title={quickTitle.trim() ? "Thêm ghi chú" : "Mở ghi chú mới"}
            aria-label="Thêm ghi chú"
            className="h-6.5 w-6.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center hover:brightness-110 transition cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      </form>
    </div>
  );
}
