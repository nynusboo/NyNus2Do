use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub notes: Option<String>,
    pub date: String,
    #[serde(default)]
    pub time: Option<String>,
    #[serde(default)]
    pub end_time: Option<String>,
    #[serde(default)]
    pub all_day: bool,
    #[serde(default)]
    pub repeat: Option<String>,
    #[serde(default = "default_priority")]
    pub priority: String,
    #[serde(default)]
    pub color: Option<String>,
    pub completed: bool,
    #[serde(default)]
    pub pomodoros_done: u32,
    #[serde(default)]
    pub google_event_id: Option<String>,
    #[serde(default)]
    pub google_account_id: Option<String>,
    pub created_at: String,
}

fn default_priority() -> String {
    "medium".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarAccount {
    pub id: String,
    pub email: String,
    pub color: String,
    pub kind: String, // "google_oauth" | "ical_url"
    #[serde(default)]
    pub ics_url: Option<String>,
    #[serde(default)]
    pub access_token: Option<String>,
    #[serde(default)]
    pub refresh_token: Option<String>,
    #[serde(default)]
    pub expires_at: Option<i64>,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GoogleOAuthConfig {
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_pin_mode")]
    pub pin_mode: String, // "desktop" | "floating"
    #[serde(default = "default_glass_theme")]
    pub glass_theme: String, // "dark" | "light"
    #[serde(default = "default_glass_style")]
    pub glass_style: String, // "clear" | "regular" | "widgets"
    #[serde(default = "default_glass_opacity")]
    pub glass_opacity: u8, // 0..=80
    #[serde(default = "default_color_palette")]
    pub color_palette: String, // "ochre" | "terracotta" | "sage" | "rosewood" | "slate"
    #[serde(default = "default_task_palette")]
    pub task_palette: String, // "warm" | "sunset" | "earth" | "pastel"
    #[serde(default = "default_focus_min")]
    pub pomodoro_focus_min: u32,
    #[serde(default = "default_short_break_min")]
    pub pomodoro_short_break_min: u32,
    #[serde(default = "default_long_break_min")]
    pub pomodoro_long_break_min: u32,
    #[serde(default = "default_true")]
    pub auto_sync_google: bool,
    #[serde(default = "default_reminder_min")]
    pub reminder_minutes: u32,
    #[serde(default)]
    pub window_x: Option<i32>,
    #[serde(default)]
    pub window_y: Option<i32>,
}

fn default_pin_mode() -> String {
    "desktop".to_string()
}

fn default_glass_theme() -> String {
    "dark".to_string()
}

fn default_glass_style() -> String {
    "clear".to_string()
}

fn default_glass_opacity() -> u8 {
    8
}

fn default_color_palette() -> String {
    "ochre".to_string()
}

fn default_task_palette() -> String {
    "warm".to_string()
}

fn default_focus_min() -> u32 {
    25
}

fn default_short_break_min() -> u32 {
    5
}

fn default_long_break_min() -> u32 {
    15
}

fn default_reminder_min() -> u32 {
    10
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            pin_mode: default_pin_mode(),
            glass_theme: default_glass_theme(),
            glass_style: default_glass_style(),
            glass_opacity: default_glass_opacity(),
            color_palette: default_color_palette(),
            task_palette: default_task_palette(),
            pomodoro_focus_min: default_focus_min(),
            pomodoro_short_break_min: default_short_break_min(),
            pomodoro_long_break_min: default_long_break_min(),
            auto_sync_google: default_true(),
            reminder_minutes: default_reminder_min(),
            window_x: None,
            window_y: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteItem {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub pinned: bool,
    pub updated_at: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppData {
    #[serde(default)]
    pub todos: Vec<TodoItem>,
    #[serde(default)]
    pub notes: Vec<NoteItem>,
    #[serde(default)]
    pub calendar_accounts: Vec<CalendarAccount>,
    #[serde(default, rename = "googleOAuthConfig", alias = "googleOauthConfig")]
    pub google_oauth_config: GoogleOAuthConfig,
    #[serde(default)]
    pub settings: AppSettings,
}

fn data_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    }
    Ok(dir.join("nynus2do-data.json"))
}

pub fn load_app_data_sync(app: &AppHandle) -> Result<AppData, String> {
    let path = data_file_path(app)?;
    if !path.exists() {
        if let Some(parent) = path.parent().and_then(|p| p.parent()) {
            let legacy = parent.join("com.glassdo.widget").join("glassdo-data.json");
            if legacy.exists() {
                if let Ok(content) = fs::read_to_string(&legacy) {
                    if let Ok(parsed) = serde_json::from_str::<AppData>(&content) {
                        return Ok(parsed);
                    }
                }
            }
        }
        return Ok(AppData::default());
    }
    let content =
        fs::read_to_string(&path).map_err(|e| format!("Failed to read app data file: {e}"))?;
    if content.trim().is_empty() {
        return Ok(AppData::default());
    }
    serde_json::from_str::<AppData>(&content)
        .map_err(|e| format!("Failed to parse app data JSON: {e}"))
}

#[tauri::command]
pub fn load_app_data(app: AppHandle) -> Result<AppData, String> {
    load_app_data_sync(&app)
}

#[tauri::command]
pub fn save_app_data(app: AppHandle, data: AppData) -> Result<(), String> {
    let path = data_file_path(&app)?;
    let tmp_path = path.with_extension("json.tmp");
    let json = serde_json::to_string(&data)
        .map_err(|e| format!("Failed to serialize app data: {e}"))?;
    fs::write(&tmp_path, json).map_err(|e| format!("Failed to write temp data file: {e}"))?;
    fs::rename(&tmp_path, &path).map_err(|e| format!("Failed to commit app data file: {e}"))?;
    Ok(())
}
