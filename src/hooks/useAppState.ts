import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AccountSyncError,
  AppData,
  AppSettings,
  CalendarAccount,
  CalendarEvent,
  ColorPalette,
  GlassStyle,
  GlassTheme,
  NoteItem,
  PinMode,
  Priority,
  RepeatRule,
  SyncResult,
  TaskPalette,
  TodoItem,
} from "../types";
import { addDays, getLocalDateStr, getNextRepeatDate } from "../utils/date";

const STORAGE_FALLBACK_KEY = "nynus2do_app_data_v1";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function createInitialData(): AppData {
  const today = getLocalDateStr();
  return {
    todos: [
      {
        id: "welcome-1",
        title: "Lập kế hoạch công việc hôm nay",
        notes: "Kéo thả widget đến góc màn hình yêu thích và tuỳ chỉnh độ trong suốt ở thanh trên.",
        date: today,
        time: "09:00",
        endTime: "10:00",
        allDay: false,
        priority: "medium",
        completed: false,
        pomodorosDone: 0,
        createdAt: new Date().toISOString(),
      },
      {
        id: "welcome-2",
        title: "Kết nối Google Calendar để đồng bộ lịch họp",
        date: addDays(today, 1),
        time: "14:00",
        endTime: "15:00",
        allDay: false,
        priority: "medium",
        completed: false,
        pomodorosDone: 0,
        createdAt: new Date().toISOString(),
      },
    ],
    notes: [],
    calendarAccounts: [],
    googleOAuthConfig: {
      clientId: "",
      clientSecret: "",
    },
    settings: {
      pinMode: "desktop",
      glassTheme: "dark",
      glassStyle: "clear",
      glassOpacity: 8,
      colorPalette: "ochre",
      taskPalette: "warm",
      pomodoroFocusMin: 25,
      pomodoroShortBreakMin: 5,
      pomodoroLongBreakMin: 15,
      autoSyncGoogle: true,
      reminderMinutes: 10,
      windowX: null,
      windowY: null,
    },
  };
}

function normalizeSettings(raw?: Partial<AppSettings>): AppSettings {
  return {
    pinMode: raw?.pinMode ?? "desktop",
    glassTheme: raw?.glassTheme ?? "dark",
    glassStyle: raw?.glassStyle ?? "clear",
    glassOpacity: typeof raw?.glassOpacity === "number" ? raw.glassOpacity : 8,
    colorPalette: raw?.colorPalette ?? "ochre",
    taskPalette: raw?.taskPalette ?? "warm",
    pomodoroFocusMin: raw?.pomodoroFocusMin ?? 25,
    pomodoroShortBreakMin: raw?.pomodoroShortBreakMin ?? 5,
    pomodoroLongBreakMin: raw?.pomodoroLongBreakMin ?? 15,
    autoSyncGoogle: typeof raw?.autoSyncGoogle === "boolean" ? raw.autoSyncGoogle : true,
    reminderMinutes: typeof raw?.reminderMinutes === "number" ? raw.reminderMinutes : 10,
    windowX: typeof raw?.windowX === "number" ? raw.windowX : null,
    windowY: typeof raw?.windowY === "number" ? raw.windowY : null,
  };
}

function normalizeAppData(raw: unknown): AppData {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const oauthRaw = (obj.googleOAuthConfig ?? obj.googleOauthConfig ?? {}) as Record<string, unknown>;
  const settings = normalizeSettings(obj.settings as Partial<AppSettings> | undefined);
  const todos = Array.isArray(obj.todos) ? (obj.todos as TodoItem[]) : [];
  const notes = Array.isArray(obj.notes) ? (obj.notes as NoteItem[]) : [];
  const calendarAccounts = Array.isArray(obj.calendarAccounts)
    ? (obj.calendarAccounts as CalendarAccount[])
    : [];
  const googleOAuthConfig = {
    clientId: typeof oauthRaw.clientId === "string" ? oauthRaw.clientId : "",
    clientSecret: typeof oauthRaw.clientSecret === "string" ? oauthRaw.clientSecret : "",
  };

  if (
    todos.length === 0 &&
    notes.length === 0 &&
    calendarAccounts.length === 0 &&
    !googleOAuthConfig.clientId
  ) {
    return { ...createInitialData(), settings };
  }
  return { todos, notes, calendarAccounts, googleOAuthConfig, settings };
}

export function useAppState() {
  const [data, setData] = useState<AppData>(() => createInitialData());
  const [loaded, setLoaded] = useState(false);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncErrors, setSyncErrors] = useState<AccountSyncError[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [hasEnvOAuthClient, setHasEnvOAuthClient] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const glassTimerRef = useRef<number | null>(null);
  const lastSyncedMsRef = useRef<number>(0);
  const dataRef = useRef<AppData>(data);
  dataRef.current = data;

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        if (isTauriRuntime()) {
          const [loadedData, oauthStatus] = await Promise.all([
            invoke<unknown>("load_app_data"),
            invoke<{ hasEnvClientId: boolean }>("get_oauth_status").catch(() => ({
              hasEnvClientId: false,
            })),
          ]);
          if (!active) return;
          setHasEnvOAuthClient(oauthStatus.hasEnvClientId);
          setData(normalizeAppData(loadedData));
        } else {
          const raw = localStorage.getItem(STORAGE_FALLBACK_KEY);
          if (raw) {
            setData(normalizeAppData(JSON.parse(raw)));
          }
        }
      } catch (err) {
        console.error("Failed to load NyNus2Do data:", err);
      } finally {
        if (active) setLoaded(true);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-glass-theme", data.settings.glassTheme);
    document.documentElement.setAttribute("data-palette", data.settings.colorPalette);
    const alpha = Math.max(0, Math.min(80, data.settings.glassOpacity)) / 100;
    document.documentElement.style.setProperty("--glass-alpha", alpha.toFixed(2));
  }, [data.settings.glassTheme, data.settings.glassOpacity, data.settings.colorPalette]);

  useEffect(() => {
    if (!loaded) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      if (isTauriRuntime()) {
        invoke("save_app_data", { data }).catch((err) =>
          console.error("Failed to persist data:", err)
        );
      } else {
        localStorage.setItem(STORAGE_FALLBACK_KEY, JSON.stringify(data));
      }
    }, 400);
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [data, loaded]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlistenPin: (() => void) | undefined;
    let unlistenMove: (() => void) | undefined;
    let unlistenReset: (() => void) | undefined;

    listen<PinMode>("pin-mode-changed", (event) => {
      setData((prev) => ({
        ...prev,
        settings: { ...prev.settings, pinMode: event.payload },
      }));
    }).then((fn) => {
      unlistenPin = fn;
    });

    listen<[number, number]>("window-moved", (event) => {
      const [x, y] = event.payload;
      setData((prev) => {
        if (prev.settings.windowX === x && prev.settings.windowY === y) return prev;
        return {
          ...prev,
          settings: { ...prev.settings, windowX: x, windowY: y },
        };
      });
    }).then((fn) => {
      unlistenMove = fn;
    });

    listen("window-position-reset", () => {
      setData((prev) => ({
        ...prev,
        settings: { ...prev.settings, windowX: null, windowY: null },
      }));
    }).then((fn) => {
      unlistenReset = fn;
    });

    return () => {
      if (unlistenPin) unlistenPin();
      if (unlistenMove) unlistenMove();
      if (unlistenReset) unlistenReset();
    };
  }, []);

  const syncCalendars = useCallback(
    async (accountsOverride?: CalendarAccount[]) => {
      const targetAccounts = accountsOverride ?? dataRef.current.calendarAccounts;
      if (targetAccounts.filter((a) => a.enabled).length === 0) {
        setEvents([]);
        setSyncErrors([]);
        return;
      }
      if (!isTauriRuntime()) return;

      setSyncing(true);
      try {
        const oauthCfg = dataRef.current.googleOAuthConfig;
        const res = await invoke<SyncResult>("sync_calendar_events", {
          accounts: targetAccounts,
          clientId: oauthCfg?.clientId || null,
          clientSecret: oauthCfg?.clientSecret || null,
        });
        setEvents(res.events);
        setSyncErrors(res.errors);
        lastSyncedMsRef.current = Date.now();
        setLastSyncedAt(new Date().toISOString());
        setData((prev) => ({
          ...prev,
          calendarAccounts: res.updatedAccounts,
        }));
      } catch (err) {
        setSyncErrors([
          {
            accountId: "global",
            email: "Google Calendar",
            message: err instanceof Error ? err.message : String(err),
          },
        ]);
      } finally {
        setSyncing(false);
      }
    },
    []
  );

  const syncIfStale = useCallback(() => {
    if (!loaded || !isTauriRuntime() || !navigator.onLine) return;
    if (!dataRef.current.calendarAccounts.some((a) => a.enabled)) return;
    if (Date.now() - lastSyncedMsRef.current > 5 * 60 * 1000) {
      syncCalendars();
    }
  }, [loaded, syncCalendars]);

  useEffect(() => {
    if (!loaded) return;
    if (data.calendarAccounts.some((a) => a.enabled)) {
      syncCalendars();
    }
    const interval = window.setInterval(() => {
      if (!navigator.onLine || document.hidden) return;
      if (dataRef.current.calendarAccounts.some((a) => a.enabled)) {
        syncCalendars();
      }
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const pushTodoToGoogle = useCallback(
    async (todo: TodoItem, account: CalendarAccount) => {
      try {
        const oauthCfg = dataRef.current.googleOAuthConfig;
        const res = await invoke<{ eventId: string; updatedAccount: CalendarAccount }>(
          "upsert_google_event",
          {
            account,
            eventId: todo.googleEventId ?? null,
            title: todo.title,
            notes: todo.notes ?? null,
            date: todo.date,
            startTime: todo.allDay ? null : todo.time ?? null,
            endTime: todo.allDay ? null : todo.endTime ?? null,
            allDay: Boolean(todo.allDay || !todo.time),
            clientId: oauthCfg?.clientId || null,
            clientSecret: oauthCfg?.clientSecret || null,
          }
        );

        setData((prev) => ({
          ...prev,
          todos: prev.todos.map((t) =>
            t.id === todo.id
              ? { ...t, googleEventId: res.eventId, googleAccountId: res.updatedAccount.id }
              : t
          ),
          calendarAccounts: prev.calendarAccounts.map((a) =>
            a.id === res.updatedAccount.id ? res.updatedAccount : a
          ),
        }));
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const msg = raw.replace(/^NEED_WRITE_SCOPE:/, "");
        setSyncErrors((prev) => [
          ...prev.filter((e) => e.accountId !== account.id),
          { accountId: account.id, email: account.email, message: msg },
        ]);
      }
    },
    []
  );

  const addTodo = useCallback(
    (input: {
      title: string;
      date: string;
      time?: string;
      endTime?: string;
      allDay?: boolean;
      repeat?: RepeatRule;
      priority?: Priority;
      color?: string;
      notes?: string;
      syncToGoogle?: boolean;
    }) => {
      const trimmed = input.title.trim();
      if (!trimmed) return;
      const isAllDay = input.allDay ?? !input.time;
      const repeat = input.repeat && input.repeat !== "none" ? input.repeat : undefined;
      const item: TodoItem = {
        id: `todo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: trimmed,
        notes: input.notes?.trim() || undefined,
        date: input.date,
        time: isAllDay ? undefined : input.time || undefined,
        endTime: isAllDay ? undefined : input.endTime || undefined,
        allDay: isAllDay,
        repeat,
        priority: input.priority ?? "medium",
        color: input.color,
        completed: false,
        pomodorosDone: 0,
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        todos: [item, ...prev.todos],
      }));

      if (isTauriRuntime()) {
        const current = dataRef.current;
        const shouldSync = input.syncToGoogle ?? current.settings.autoSyncGoogle;
        const googleAcc = current.calendarAccounts.find(
          (a) => a.enabled && a.kind === "google_oauth"
        );
        if (shouldSync && googleAcc) {
          pushTodoToGoogle(item, googleAcc);
        }
      }
    },
    [pushTodoToGoogle]
  );

  const updateTodo = useCallback(
    (id: string, patch: Partial<TodoItem>, syncToGoogle?: boolean) => {
      const existing = dataRef.current.todos.find((t) => t.id === id);
      if (!existing) return;
      const updated: TodoItem = { ...existing, ...patch };
      if (updated.allDay) {
        updated.time = undefined;
        updated.endTime = undefined;
      }

      setData((prev) => ({
        ...prev,
        todos: prev.todos.map((t) => (t.id === id ? updated : t)),
      }));

      if (isTauriRuntime()) {
        const current = dataRef.current;
        const shouldSync =
          syncToGoogle !== undefined ? syncToGoogle : Boolean(updated.googleEventId);
        const scheduleChanged =
          patch.title !== undefined ||
          patch.notes !== undefined ||
          patch.date !== undefined ||
          patch.time !== undefined ||
          patch.endTime !== undefined ||
          patch.allDay !== undefined ||
          (syncToGoogle === true && !existing.googleEventId);

        if (shouldSync && scheduleChanged) {
          const googleAcc =
            current.calendarAccounts.find(
              (a) => a.id === updated.googleAccountId && a.enabled && a.kind === "google_oauth"
            ) ?? current.calendarAccounts.find((a) => a.enabled && a.kind === "google_oauth");
          if (googleAcc) {
            pushTodoToGoogle(updated, googleAcc);
          }
        }
      }
    },
    [pushTodoToGoogle]
  );

  const toggleTodo = useCallback(
    (id: string) => {
      const existing = dataRef.current.todos.find((t) => t.id === id);
      if (!existing) return;

      const completingRecurring =
        !existing.completed && existing.repeat && existing.repeat !== "none";
      const nextDate = completingRecurring
        ? getNextRepeatDate(existing.date, existing.repeat!)
        : null;

      const nextOccurrence: TodoItem | null = nextDate
        ? {
            id: `todo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title: existing.title,
            notes: existing.notes,
            date: nextDate,
            time: existing.time,
            endTime: existing.endTime,
            allDay: existing.allDay,
            repeat: existing.repeat,
            priority: existing.priority,
            color: existing.color,
            completed: false,
            pomodorosDone: 0,
            createdAt: new Date().toISOString(),
          }
        : null;

      setData((prev) => {
        const mapped = prev.todos.map((t) =>
          t.id === id
            ? {
                ...t,
                completed: !t.completed,
                repeat: nextOccurrence ? undefined : t.repeat,
              }
            : t
        );
        return {
          ...prev,
          todos: nextOccurrence ? [nextOccurrence, ...mapped] : mapped,
        };
      });

      if (nextOccurrence && isTauriRuntime() && dataRef.current.settings.autoSyncGoogle) {
        const googleAcc =
          dataRef.current.calendarAccounts.find(
            (a) => a.id === existing.googleAccountId && a.enabled && a.kind === "google_oauth"
          ) ?? dataRef.current.calendarAccounts.find((a) => a.enabled && a.kind === "google_oauth");
        if (googleAcc) {
          pushTodoToGoogle(nextOccurrence, googleAcc);
        }
      }
    },
    [pushTodoToGoogle]
  );

  const rescheduleOverdueToToday = useCallback(() => {
    const todayStr = getLocalDateStr();
    const overdue = dataRef.current.todos.filter((t) => !t.completed && t.date < todayStr);
    if (overdue.length === 0) return;

    setData((prev) => ({
      ...prev,
      todos: prev.todos.map((t) =>
        !t.completed && t.date < todayStr ? { ...t, date: todayStr } : t
      ),
    }));

    if (isTauriRuntime()) {
      for (const t of overdue) {
        if (!t.googleEventId) continue;
        const googleAcc =
          dataRef.current.calendarAccounts.find(
            (a) => a.id === t.googleAccountId && a.enabled && a.kind === "google_oauth"
          ) ?? dataRef.current.calendarAccounts.find((a) => a.enabled && a.kind === "google_oauth");
        if (googleAcc) {
          pushTodoToGoogle({ ...t, date: todayStr }, googleAcc);
        }
      }
    }
  }, [pushTodoToGoogle]);

  const updateGoogleEvent = useCallback(
    async (
      event: CalendarEvent,
      patch: {
        title: string;
        notes?: string;
        date: string;
        time?: string;
        endTime?: string;
        allDay: boolean;
      }
    ) => {
      if (!isTauriRuntime() || !event.rawEventId) return;
      const account = dataRef.current.calendarAccounts.find((a) => a.id === event.accountId);
      if (!account) return;
      try {
        const oauthCfg = dataRef.current.googleOAuthConfig;
        const res = await invoke<{ eventId: string; updatedAccount: CalendarAccount }>(
          "upsert_google_event",
          {
            account,
            eventId: event.rawEventId,
            title: patch.title,
            notes: patch.notes ?? null,
            date: patch.date,
            startTime: patch.allDay ? null : patch.time ?? null,
            endTime: patch.allDay ? null : patch.endTime ?? null,
            allDay: patch.allDay,
            clientId: oauthCfg?.clientId || null,
            clientSecret: oauthCfg?.clientSecret || null,
          }
        );
        const nextAccounts = dataRef.current.calendarAccounts.map((a) =>
          a.id === res.updatedAccount.id ? res.updatedAccount : a
        );
        setData((prev) => ({ ...prev, calendarAccounts: nextAccounts }));
        await syncCalendars(nextAccounts);
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const msg = raw.replace(/^NEED_WRITE_SCOPE:/, "");
        setSyncErrors((prev) => [
          ...prev.filter((e) => e.accountId !== account.id),
          { accountId: account.id, email: account.email, message: msg },
        ]);
      }
    },
    [syncCalendars]
  );

  const deleteGoogleEventItem = useCallback(async (event: CalendarEvent) => {
    if (!isTauriRuntime() || !event.rawEventId) return;
    const account = dataRef.current.calendarAccounts.find((a) => a.id === event.accountId);
    if (!account) return;

    setEvents((prev) => prev.filter((e) => e.id !== event.id));
    try {
      const oauthCfg = dataRef.current.googleOAuthConfig;
      const updatedAcc = await invoke<CalendarAccount>("delete_google_event", {
        account,
        eventId: event.rawEventId,
        clientId: oauthCfg?.clientId || null,
        clientSecret: oauthCfg?.clientSecret || null,
      });
      setData((prev) => ({
        ...prev,
        calendarAccounts: prev.calendarAccounts.map((a) =>
          a.id === updatedAcc.id ? updatedAcc : a
        ),
      }));
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const msg = raw.replace(/^NEED_WRITE_SCOPE:/, "");
      setSyncErrors((prev) => [
        ...prev.filter((e) => e.accountId !== account.id),
        { accountId: account.id, email: account.email, message: msg },
      ]);
    }
  }, []);

  const deleteTodo = useCallback((id: string) => {
    const existing = dataRef.current.todos.find((t) => t.id === id);
    setData((prev) => ({
      ...prev,
      todos: prev.todos.filter((t) => t.id !== id),
    }));

    if (isTauriRuntime() && existing?.googleEventId) {
      const current = dataRef.current;
      const googleAcc =
        current.calendarAccounts.find(
          (a) => a.id === existing.googleAccountId && a.enabled && a.kind === "google_oauth"
        ) ?? current.calendarAccounts.find((a) => a.enabled && a.kind === "google_oauth");
      if (googleAcc) {
        const oauthCfg = current.googleOAuthConfig;
        invoke<CalendarAccount>("delete_google_event", {
          account: googleAcc,
          eventId: existing.googleEventId,
          clientId: oauthCfg?.clientId || null,
          clientSecret: oauthCfg?.clientSecret || null,
        })
          .then((updatedAcc) => {
            setData((prev) => ({
              ...prev,
              calendarAccounts: prev.calendarAccounts.map((a) =>
                a.id === updatedAcc.id ? updatedAcc : a
              ),
            }));
          })
          .catch((err) => {
            const raw = err instanceof Error ? err.message : String(err);
            const msg = raw.replace(/^NEED_WRITE_SCOPE:/, "");
            setSyncErrors((prev) => [
              ...prev.filter((e) => e.accountId !== googleAcc.id),
              { accountId: googleAcc.id, email: googleAcc.email, message: msg },
            ]);
          });
      }
    }
  }, []);

  const incrementTodoPomodoro = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      todos: prev.todos.map((t) =>
        t.id === id ? { ...t, pomodorosDone: (t.pomodorosDone || 0) + 1 } : t
      ),
    }));
  }, []);

  const setPinMode = useCallback(async (mode: PinMode) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, pinMode: mode },
    }));
    if (isTauriRuntime()) {
      await invoke("set_pin_mode", { mode }).catch((err) =>
        console.error("Failed to switch pin mode:", err)
      );
    }
  }, []);

  const setGlassAppearance = useCallback(
    (patch: {
      theme?: GlassTheme;
      style?: GlassStyle;
      opacity?: number;
      palette?: ColorPalette;
      taskPalette?: TaskPalette;
    }) => {
      setData((prev) => {
        const nextTheme = patch.theme ?? prev.settings.glassTheme;
        const nextStyle = patch.style ?? prev.settings.glassStyle;
        const nextOpacity =
          typeof patch.opacity === "number" ? patch.opacity : prev.settings.glassOpacity;
        const nextPalette = patch.palette ?? prev.settings.colorPalette;
        const nextTaskPalette = patch.taskPalette ?? prev.settings.taskPalette;

        if (isTauriRuntime()) {
          const needsNativeUpdate =
            patch.theme !== undefined ||
            patch.style !== undefined ||
            patch.opacity !== undefined ||
            patch.palette !== undefined;
          if (needsNativeUpdate) {
            if (glassTimerRef.current) {
              window.clearTimeout(glassTimerRef.current);
            }
            const delay =
              patch.opacity !== undefined &&
              patch.theme === undefined &&
              patch.style === undefined &&
              patch.palette === undefined
                ? 90
                : 0;
            glassTimerRef.current = window.setTimeout(() => {
              invoke("set_glass_appearance", {
                theme: nextTheme,
                style: nextStyle,
                opacity: nextOpacity,
                palette: nextPalette,
              }).catch((err) => console.error("Failed to update glass appearance:", err));
            }, delay);
          }
        }

        return {
          ...prev,
          settings: {
            ...prev.settings,
            glassTheme: nextTheme,
            glassStyle: nextStyle,
            glassOpacity: nextOpacity,
            colorPalette: nextPalette,
            taskPalette: nextTaskPalette,
          },
        };
      });
    },
    []
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const setGoogleOAuthConfig = useCallback((clientId: string, clientSecret: string) => {
    setData((prev) => ({
      ...prev,
      googleOAuthConfig: { clientId, clientSecret },
    }));
  }, []);

  const addCalendarAccount = useCallback(
    (account: CalendarAccount) => {
      setData((prev) => {
        const exists = prev.calendarAccounts.some(
          (a) => a.email.toLowerCase() === account.email.toLowerCase() && a.kind === account.kind
        );
        const nextAccounts = exists
          ? prev.calendarAccounts.map((a) =>
              a.email.toLowerCase() === account.email.toLowerCase() && a.kind === account.kind
                ? { ...account, color: a.color }
                : a
            )
          : [...prev.calendarAccounts, account];
        syncCalendars(nextAccounts);
        return { ...prev, calendarAccounts: nextAccounts };
      });
    },
    [syncCalendars]
  );

  const toggleCalendarAccount = useCallback(
    (id: string) => {
      setData((prev) => {
        const nextAccounts = prev.calendarAccounts.map((a) =>
          a.id === id ? { ...a, enabled: !a.enabled } : a
        );
        syncCalendars(nextAccounts);
        return { ...prev, calendarAccounts: nextAccounts };
      });
    },
    [syncCalendars]
  );

  const removeCalendarAccount = useCallback(
    (id: string) => {
      setData((prev) => {
        const nextAccounts = prev.calendarAccounts.filter((a) => a.id !== id);
        syncCalendars(nextAccounts);
        return { ...prev, calendarAccounts: nextAccounts };
      });
    },
    [syncCalendars]
  );

  const addNote = useCallback(
    (input?: { title?: string; content?: string; color?: string }): NoteItem => {
      const now = new Date().toISOString();
      const note: NoteItem = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: input?.title?.trim() ?? "",
        content: input?.content ?? "",
        color: input?.color,
        pinned: false,
        updatedAt: now,
        createdAt: now,
      };
      setData((prev) => ({
        ...prev,
        notes: [note, ...prev.notes],
      }));
      return note;
    },
    []
  );

  const updateNote = useCallback(
    (
      id: string,
      patch: Partial<Pick<NoteItem, "title" | "content" | "color" | "pinned">>
    ) => {
      const now = new Date().toISOString();
      setData((prev) => ({
        ...prev,
        notes: prev.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: now } : n)),
      }));
    },
    []
  );

  const togglePinNote = useCallback((id: string) => {
    const now = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, pinned: !n.pinned, updatedAt: now } : n
      ),
    }));
  }, []);

  const deleteNote = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== id),
    }));
  }, []);

  return {
    data,
    loaded,
    events,
    syncing,
    syncErrors,
    lastSyncedAt,
    hasEnvOAuthClient,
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
    setGoogleOAuthConfig,
    addCalendarAccount,
    toggleCalendarAccount,
    removeCalendarAccount,
    syncCalendars,
    syncIfStale,
    updateGoogleEvent,
    deleteGoogleEventItem,
  };
}
