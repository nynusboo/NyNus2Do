export type Priority = "low" | "medium" | "high";
export type PinMode = "desktop" | "floating";
export type GlassTheme = "dark" | "light";
export type GlassStyle = "clear" | "regular" | "widgets";
export type ColorPalette = "ochre" | "terracotta" | "sage" | "rosewood" | "slate";
export type TaskPalette = "warm" | "sunset" | "earth" | "pastel";
export type AppMode = "calendar" | "notes" | "pomodoro";
export type PomodoroPhase = "focus" | "shortBreak" | "longBreak";
export type RepeatRule = "none" | "daily" | "weekdays" | "weekly";

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  color?: string;
  pinned: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface TodoItem {
  id: string;
  title: string;
  notes?: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  endTime?: string; // HH:mm
  allDay?: boolean;
  repeat?: RepeatRule;
  priority: Priority;
  color?: string;
  completed: boolean;
  pomodorosDone: number;
  googleEventId?: string;
  googleAccountId?: string;
  createdAt: string;
}

export interface CalendarAccount {
  id: string;
  email: string;
  color: string;
  kind: "google_oauth" | "ical_url";
  icsUrl?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  enabled: boolean;
}

export interface CalendarEvent {
  id: string;
  rawEventId?: string;
  accountId: string;
  accountEmail: string;
  accountColor: string;
  title: string;
  startIso: string;
  endIso: string;
  allDay: boolean;
  location?: string;
}

export interface AccountSyncError {
  accountId: string;
  email: string;
  message: string;
}

export interface SyncResult {
  events: CalendarEvent[];
  updatedAccounts: CalendarAccount[];
  errors: AccountSyncError[];
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
}

export interface AppSettings {
  pinMode: PinMode;
  glassTheme: GlassTheme;
  glassStyle: GlassStyle;
  glassOpacity: number; // 0..75
  colorPalette: ColorPalette;
  taskPalette: TaskPalette;
  pomodoroFocusMin: number;
  pomodoroShortBreakMin: number;
  pomodoroLongBreakMin: number;
  autoSyncGoogle: boolean;
  reminderMinutes: number;
  windowX?: number | null;
  windowY?: number | null;
}

export interface AppData {
  todos: TodoItem[];
  notes: NoteItem[];
  calendarAccounts: CalendarAccount[];
  googleOAuthConfig: GoogleOAuthConfig;
  settings: AppSettings;
}
