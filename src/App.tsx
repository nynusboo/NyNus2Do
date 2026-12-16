import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Check, Maximize2, Pause, Play } from "lucide-react";
import type { AppMode, CalendarEvent, TodoItem } from "./types";
import { isTauriRuntime, useAppState } from "./hooks/useAppState";
import { usePomodoro } from "./hooks/usePomodoro";
import { useReminders } from "./hooks/useReminders";
import {
  extractLocalDateFromIso,
  extractLocalTimeFromIso,
  getLocalDateStr,
  timeToMinutes,
} from "./utils/date";
import { resolveTodoColor } from "./utils/palettes";
import { TitleBar } from "./components/TitleBar";
import { ViewTabs } from "./components/ViewTabs";
import { NotesPanel } from "./components/NotesPanel";
import { PomodoroPanel } from "./components/PomodoroPanel";
import { ScheduleFeed } from "./components/ScheduleFeed";
import { QuickAddBar } from "./components/QuickAddBar";
import { TaskEditDrawer } from "./components/TaskEditDrawer";
import { CalendarSettingsModal } from "./components/CalendarSettingsModal";

export default function App() {
  const {
    data,
    events,
    syncing,
    syncErrors,
    lastSyncedAt,
    addTodo,
    updateTodo,
    toggleTodo,
    deleteTodo,
    rescheduleOverdueToToday,
    incrementTodoPomodoro,
    addNote,
    updateNote,
    togglePinNote,
    deleteNote,
    setPinMode,
    setGlassAppearance,
    updateSettings,
    addCalendarAccount,
    toggleCalendarAccount,
    removeCalendarAccount,
    syncCalendars,
    syncIfStale,
    updateGoogleEvent,
    deleteGoogleEventItem,
  } = useAppState();

  const todayStr = getLocalDateStr();

  const [mode, setMode] = useState<AppMode>("calendar");
  const [miniMode, setMiniMode] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [scrollTrigger, setScrollTrigger] = useState(0);
  const [windowFocused, setWindowFocused] = useState(true);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState<TodoItem | null>(null);
  const [editingGoogleEvent, setEditingGoogleEvent] = useState<CalendarEvent | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [modalInitialDate, setModalInitialDate] = useState(todayStr);
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);

  const quickAddInputRef = useRef<HTMLInputElement>(null);

  const pomodoro = usePomodoro({
    focusMin: data.settings.pomodoroFocusMin,
    shortBreakMin: data.settings.pomodoroShortBreakMin,
    longBreakMin: data.settings.pomodoroLongBreakMin,
    onFocusComplete: (taskId) => {
      if (taskId) incrementTodoPomodoro(taskId);
    },
  });

  useReminders({
    todos: data.todos,
    events,
    reminderMinutes: data.settings.reminderMinutes,
  });

  useEffect(() => {
    if (isTauriRuntime()) {
      const win = getCurrentWindow();
      let unlisten: (() => void) | undefined;
      win.isFocused().then(setWindowFocused).catch(() => {});
      win
        .onFocusChanged(({ payload }) => {
          setWindowFocused(payload);
        })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
      return () => {
        if (unlisten) unlisten();
      };
    }

    const onFocus = () => setWindowFocused(true);
    const onBlur = () => setWindowFocused(false);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-window-focused", windowFocused ? "true" : "false");
    if (windowFocused) {
      syncIfStale();
    }
  }, [windowFocused, syncIfStale]);

  const toggleMiniMode = useCallback((nextMini: boolean) => {
    setMiniMode(nextMini);
    if (isTauriRuntime()) {
      invoke("set_mini_mode", { mini: nextMini }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    listen("focus-quick-add", () => {
      setMiniMode(false);
      invoke("set_mini_mode", { mini: false }).catch(() => {});
      setMode("calendar");
      window.setTimeout(() => {
        quickAddInputRef.current?.focus();
      }, 60);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const pendingTodos = useMemo(() => data.todos.filter((t) => !t.completed), [data.todos]);
  const hasGoogleOAuthAccount = useMemo(
    () => data.calendarAccounts.some((a) => a.enabled && a.kind === "google_oauth"),
    [data.calendarAccounts]
  );

  const nextTodayTodo = useMemo(() => {
    const todays = data.todos
      .filter((t) => !t.completed && t.date === todayStr)
      .sort((a, b) => {
        const am = a.time ? timeToMinutes(a.time) : 1440;
        const bm = b.time ? timeToMinutes(b.time) : 1440;
        return am - bm;
      });
    return todays[0] ?? null;
  }, [data.todos, todayStr]);

  const nextTodayEvent = useMemo(() => {
    const syncedIds = new Set(data.todos.map((t) => t.googleEventId).filter(Boolean));
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todays = events
      .filter(
        (ev) =>
          !(ev.rawEventId && syncedIds.has(ev.rawEventId)) &&
          extractLocalDateFromIso(ev.startIso) === todayStr &&
          (ev.allDay || timeToMinutes(extractLocalTimeFromIso(ev.endIso)) >= nowMin)
      )
      .sort((a, b) => a.startIso.localeCompare(b.startIso));
    return todays[0] ?? null;
  }, [events, data.todos, todayStr]);

  const handleTogglePinMode = () => {
    setPinMode(data.settings.pinMode === "desktop" ? "floating" : "desktop");
  };

  const handlePickDateFromHeader = (date: string) => {
    setSelectedDate(date);
    setMode("calendar");
    setScrollTrigger((n) => n + 1);
  };

  const handleJumpToday = useCallback(() => {
    const today = getLocalDateStr();
    setSelectedDate(today);
    setMode("calendar");
    setScrollTrigger((n) => n + 1);
  }, []);

  const handleFocusPomodoro = (taskId: string, title: string) => {
    setMode("pomodoro");
    pomodoro.focusOnTask(taskId, title);
  };

  const openCreateModal = (initialDraft: string, dateOverride?: string) => {
    setEditingTodo(null);
    setEditingGoogleEvent(null);
    setDraftTitle(initialDraft);
    setModalInitialDate(dateOverride ?? selectedDate);
    setTaskModalOpen(true);
  };

  const openEditModal = (todo: TodoItem) => {
    setEditingGoogleEvent(null);
    setEditingTodo(todo);
    setDraftTitle("");
    setModalInitialDate(todo.date);
    setTaskModalOpen(true);
  };

  const openEditGoogleModal = (ev: CalendarEvent) => {
    setEditingTodo(null);
    setEditingGoogleEvent(ev);
    setDraftTitle("");
    setModalInitialDate(extractLocalDateFromIso(ev.startIso));
    setTaskModalOpen(true);
  };

  const closeTaskModal = () => {
    setTaskModalOpen(false);
    setEditingTodo(null);
    setEditingGoogleEvent(null);
    setDraftTitle("");
  };

  const inTauri = isTauriRuntime();
  const mins = String(Math.floor(pomodoro.secondsLeft / 60)).padStart(2, "0");
  const secs = String(pomodoro.secondsLeft % 60).padStart(2, "0");

  return (
    <div
      className={
        inTauri
          ? "h-screen w-screen bg-transparent"
          : "browser-preview-stage h-screen w-screen flex items-center justify-center p-4"
      }
    >
      <div
        className={`liquid-shell rounded-[24px] flex flex-col overflow-hidden ${
          inTauri
            ? "h-full w-full"
            : miniMode
              ? "h-[86px] w-[318px] max-w-full"
              : "h-[620px] w-[318px] max-h-full max-w-full"
        }`}
      >
        {miniMode ? (
          <div
            data-tauri-drag-region
            className="h-full w-full px-3 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
          >
            <img
              data-tauri-drag-region
              src="/favicon.png"
              alt="NyNus2Do"
              title="Nhấn để mở tương tác"
              onMouseDown={() => {
                if (isTauriRuntime()) getCurrentWindow().setFocus().catch(() => {});
              }}
              className="w-5.5 h-5.5 object-contain shrink-0 cursor-pointer"
            />

            {pomodoro.running || mode === "pomodoro" ? (
              <div className="flex-1 min-w-0 flex items-center gap-2">
                <span className="text-[18px] font-semibold tabular-nums leading-none text-[var(--accent)]">
                  {mins}:{secs}
                </span>
                <span className="text-[11px] text-[var(--text-secondary)] truncate flex-1">
                  {pomodoro.linkedTaskTitle || "Pomodoro"}
                </span>
                <button
                  type="button"
                  onClick={pomodoro.toggleRun}
                  className="liquid-pill w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  {pomodoro.running ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ) : nextTodayTodo ? (
              <div className="flex-1 min-w-0 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleTodo(nextTodayTodo.id)}
                  data-checked={nextTodayTodo.completed}
                  className="tx-check shrink-0"
                  style={{
                    borderColor: resolveTodoColor(nextTodayTodo, data.settings.taskPalette),
                  }}
                >
                  {nextTodayTodo.completed && <Check className="w-3 h-3" />}
                </button>
                <div
                  onClick={() => openEditModal(nextTodayTodo)}
                  className="flex-1 min-w-0 cursor-pointer"
                >
                  <p className="text-[12px] font-medium truncate leading-tight">
                    {nextTodayTodo.title}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)] tabular-nums leading-tight">
                    {nextTodayTodo.allDay ? "Cả ngày" : nextTodayTodo.time || "Hôm nay"}
                  </p>
                </div>
              </div>
            ) : nextTodayEvent ? (
              <div
                onClick={() => (nextTodayEvent.rawEventId ? openEditGoogleModal(nextTodayEvent) : undefined)}
                className="flex-1 min-w-0 cursor-pointer"
              >
                <p className="text-[12px] font-medium truncate leading-tight">
                  {nextTodayEvent.title}
                </p>
                <p className="text-[10px] text-[var(--accent)] tabular-nums leading-tight">
                  {nextTodayEvent.allDay
                    ? "Cả ngày · Google"
                    : `${extractLocalTimeFromIso(nextTodayEvent.startIso)} · Google`}
                </p>
              </div>
            ) : (
              <span
                data-tauri-drag-region
                className="flex-1 text-[11.5px] text-[var(--text-muted)] truncate"
              >
                Trống lịch hôm nay
              </span>
            )}

            <button
              type="button"
              onClick={() => toggleMiniMode(false)}
              title="Mở rộng"
              className="liquid-pill w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <>
            <TitleBar
              pinMode={data.settings.pinMode}
              onTogglePinMode={handleTogglePinMode}
              glassTheme={data.settings.glassTheme}
              glassStyle={data.settings.glassStyle}
              glassOpacity={data.settings.glassOpacity}
              colorPalette={data.settings.colorPalette}
              taskPalette={data.settings.taskPalette}
              reminderMinutes={data.settings.reminderMinutes}
              onChangeReminderMinutes={(m) => updateSettings({ reminderMinutes: m })}
              onUpdateGlass={setGlassAppearance}
              connectedAccountsCount={data.calendarAccounts.filter((a) => a.enabled).length}
              syncing={syncing}
              onOpenCalendarModal={() => setCalendarModalOpen(true)}
              selectedDate={selectedDate}
              onPickDate={handlePickDateFromHeader}
              onJumpToday={handleJumpToday}
              todos={data.todos}
              events={events}
            />

            <ViewTabs
              mode={mode}
              onChangeMode={setMode}
              onJumpToday={handleJumpToday}
              onEnterMiniMode={() => toggleMiniMode(true)}
              pomodoroRunning={pomodoro.running}
              pomodoroSecondsLeft={pomodoro.secondsLeft}
            />

            {mode === "pomodoro" ? (
              <PomodoroPanel
                phase={pomodoro.phase}
                secondsLeft={pomodoro.secondsLeft}
                progress={pomodoro.progress}
                running={pomodoro.running}
                completedSessions={pomodoro.completedSessions}
                linkedTaskId={pomodoro.linkedTaskId}
                linkedTaskTitle={pomodoro.linkedTaskTitle}
                pendingTodos={pendingTodos}
                focusMin={data.settings.pomodoroFocusMin}
                shortBreakMin={data.settings.pomodoroShortBreakMin}
                longBreakMin={data.settings.pomodoroLongBreakMin}
                onToggleRun={pomodoro.toggleRun}
                onReset={pomodoro.reset}
                onSkip={pomodoro.skip}
                onSwitchPhase={pomodoro.switchPhase}
                onSelectTask={pomodoro.focusOnTask}
                onClearLinkedTask={pomodoro.clearLinkedTask}
                onChangeDurations={updateSettings}
              />
            ) : mode === "notes" ? (
              <NotesPanel
                notes={data.notes}
                taskPalette={data.settings.taskPalette}
                onAddNote={addNote}
                onUpdateNote={updateNote}
                onTogglePin={togglePinNote}
                onDeleteNote={deleteNote}
              />
            ) : (
              <ScheduleFeed
                todos={data.todos}
                events={events}
                taskPalette={data.settings.taskPalette}
                focusDate={selectedDate}
                scrollTrigger={scrollTrigger}
                activePomodoroTaskId={pomodoro.linkedTaskId}
                onSelectDate={setSelectedDate}
                onToggleTodo={toggleTodo}
                onEditTodo={openEditModal}
                onEditGoogleEvent={openEditGoogleModal}
                onRescheduleOverdue={rescheduleOverdueToToday}
                onCreateForDate={(d) => openCreateModal("", d)}
                onFocusPomodoro={handleFocusPomodoro}
              />
            )}

            {mode === "calendar" && (
              <QuickAddBar
                defaultDate={selectedDate}
                inputRef={quickAddInputRef}
                onAdd={addTodo}
                onOpenPopup={(draft) => openCreateModal(draft)}
              />
            )}
          </>
        )}
      </div>

      <TaskEditDrawer
        key={
          editingGoogleEvent?.id ??
          editingTodo?.id ??
          (taskModalOpen ? `new_${modalInitialDate}_${draftTitle}` : "closed")
        }
        open={taskModalOpen}
        todo={editingTodo}
        googleEvent={editingGoogleEvent}
        initialDate={modalInitialDate}
        initialTitle={draftTitle}
        taskPalette={data.settings.taskPalette}
        hasGoogleOAuthAccount={hasGoogleOAuthAccount}
        autoSyncGoogle={data.settings.autoSyncGoogle}
        onClose={closeTaskModal}
        onCreate={addTodo}
        onSave={updateTodo}
        onDelete={deleteTodo}
        onSaveGoogleEvent={updateGoogleEvent}
        onDeleteGoogleEvent={deleteGoogleEventItem}
        onFocusPomodoro={handleFocusPomodoro}
      />

      <CalendarSettingsModal
        open={calendarModalOpen}
        onClose={() => setCalendarModalOpen(false)}
        accounts={data.calendarAccounts}
        syncing={syncing}
        syncErrors={syncErrors}
        lastSyncedAt={lastSyncedAt}
        autoSyncGoogle={data.settings.autoSyncGoogle}
        onToggleAutoSync={(enabled) => updateSettings({ autoSyncGoogle: enabled })}
        onAddAccount={addCalendarAccount}
        onToggleAccount={toggleCalendarAccount}
        onRemoveAccount={removeCalendarAccount}
        onSyncNow={() => syncCalendars()}
      />
    </div>
  );
}
