use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{LogicalSize, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;
use tokio::sync::Notify;

#[derive(Clone, Debug)]
struct GlassState {
    theme: String,
    style: String,
    opacity: u8,
    palette: String,
    focused: bool,
    applied_native: bool,
    ignoring_cursor: bool,
    bootstrapped: bool,
    visible: bool,
    bounds_x: i32,
    bounds_y: i32,
    bounds_w: u32,
    bounds_h: u32,
    scale: f64,
}

impl Default for GlassState {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            style: "clear".to_string(),
            opacity: 8,
            palette: "ochre".to_string(),
            focused: false,
            applied_native: false,
            ignoring_cursor: false,
            bootstrapped: false,
            visible: true,
            bounds_x: 0,
            bounds_y: 0,
            bounds_w: 318,
            bounds_h: 620,
            scale: 1.0,
        }
    }
}

static GLASS_STATE: OnceLock<Mutex<GlassState>> = OnceLock::new();
static NORMAL_HEIGHT: OnceLock<Mutex<f64>> = OnceLock::new();
static HITTEST_GENERATION: AtomicU64 = AtomicU64::new(0);
static WAKE_HITTEST: OnceLock<Notify> = OnceLock::new();

fn glass_state_lock() -> &'static Mutex<GlassState> {
    GLASS_STATE.get_or_init(|| Mutex::new(GlassState::default()))
}

fn normal_height_lock() -> &'static Mutex<f64> {
    NORMAL_HEIGHT.get_or_init(|| Mutex::new(620.0))
}

fn wake_notify() -> &'static Notify {
    WAKE_HITTEST.get_or_init(Notify::new)
}

pub fn update_cached_bounds(window: &WebviewWindow) {
    let Ok(pos) = window.outer_position() else {
        return;
    };
    let Ok(size) = window.outer_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    if let Ok(mut guard) = glass_state_lock().lock() {
        guard.bounds_x = pos.x;
        guard.bounds_y = pos.y;
        guard.bounds_w = size.width;
        guard.bounds_h = size.height;
        guard.scale = scale;
    }
}

pub fn set_window_visible(visible: bool) {
    if let Ok(mut guard) = glass_state_lock().lock() {
        guard.visible = visible;
    }
    if visible {
        wake_notify().notify_waiters();
    }
}

fn set_click_through(window: &WebviewWindow, ignore: bool) {
    let changed = {
        let Ok(mut guard) = glass_state_lock().lock() else {
            return;
        };
        if guard.ignoring_cursor == ignore {
            false
        } else {
            guard.ignoring_cursor = ignore;
            true
        }
    };
    if changed {
        let _ = window.set_ignore_cursor_events(ignore);
    }
}

pub fn init_glass_state(theme: &str, style: &str, opacity: u8, palette: &str, focused: bool) {
    if let Ok(mut guard) = glass_state_lock().lock() {
        guard.theme = theme.to_string();
        guard.style = style.to_string();
        guard.opacity = opacity;
        guard.palette = palette.to_string();
        guard.focused = focused;
        guard.applied_native = false;
        guard.ignoring_cursor = false;
        guard.bootstrapped = false;
    }
}

/// Dock widget flush near the top-right corner of the primary monitor's work area.
pub fn position_top_right(window: &WebviewWindow) {
    let monitor = window
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| window.current_monitor().ok().flatten());
    let Some(monitor) = monitor else {
        return;
    };

    let work = monitor.work_area();
    let scale = monitor.scale_factor();
    let win_size = window.outer_size().unwrap_or_else(|_| {
        PhysicalSize::new((318.0 * scale) as u32, (620.0 * scale) as u32)
    });
    let margin = (10.0 * scale).round() as i32;

    let x = work.position.x + work.size.width as i32 - win_size.width as i32 - margin;
    let y = work.position.y + margin;

    let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
    update_cached_bounds(window);
}

/// Restore user's previously dragged position if visible on a connected monitor,
/// otherwise dock flush at top-right.
pub fn restore_or_position_top_right(
    window: &WebviewWindow,
    saved_x: Option<i32>,
    saved_y: Option<i32>,
) {
    if let (Some(x), Some(y)) = (saved_x, saved_y) {
        if let Ok(monitors) = window.available_monitors() {
            let valid = monitors.iter().any(|m| {
                let area = m.work_area();
                let left = area.position.x - 40;
                let top = area.position.y - 20;
                let right = area.position.x + area.size.width as i32 - 60;
                let bottom = area.position.y + area.size.height as i32 - 60;
                x >= left && x <= right && y >= top && y <= bottom
            });
            if valid {
                let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
                update_cached_bounds(window);
                return;
            }
        }
    }
    position_top_right(window);
}

fn apply_native_glass_on_main(window: &WebviewWindow, snapshot: &GlassState) {
    #[cfg(target_os = "macos")]
    {
        use window_vibrancy::{
            apply_liquid_glass, apply_vibrancy, clear_liquid_glass, clear_vibrancy,
            LiquidGlassOptions, NSGlassEffectViewStyle, NSVisualEffectMaterial,
            NSVisualEffectState,
        };

        let _ = clear_liquid_glass(window);
        let _ = clear_vibrancy(window);

        if !snapshot.focused {
            let _ = window.set_shadow(false);
            return;
        }

        let _ = window.set_shadow(true);
        let glass_style = match snapshot.style.as_str() {
            "widgets" => NSGlassEffectViewStyle::Widgets,
            _ => NSGlassEffectViewStyle::Regular,
        };

        // Attach NSGlassEffectView behind WKWebView without reparenting WKWebView
        // so focus/click events stay uninterrupted.
        let options = LiquidGlassOptions::new(glass_style)
            .radius(24.0)
            .opaque(false)
            .interactive(true);

        if apply_liquid_glass(window, options).is_err() {
            let material = if snapshot.theme == "light" {
                NSVisualEffectMaterial::Popover
            } else {
                NSVisualEffectMaterial::HudWindow
            };
            let _ = apply_vibrancy(
                window,
                material,
                Some(NSVisualEffectState::Active),
                Some(24.0),
            );
        }
    }

    #[cfg(target_os = "windows")]
    {
        use window_vibrancy::{apply_acrylic, apply_mica, clear_acrylic, clear_mica};

        let _ = clear_acrylic(window);
        let _ = clear_mica(window);

        if !snapshot.focused {
            let _ = window.set_shadow(false);
            return;
        }

        let _ = window.set_shadow(true);
        let alpha = ((snapshot.opacity as f32) * 0.7 + 205.0).clamp(205.0, 250.0) as u8;
        let tint = if snapshot.theme == "light" {
            match snapshot.palette.as_str() {
                "sage" => Some((244, 250, 245, alpha)),
                "rosewood" => Some((253, 245, 247, alpha)),
                "slate" => Some((243, 248, 254, alpha)),
                _ => Some((254, 249, 240, alpha)),
            }
        } else {
            match snapshot.palette.as_str() {
                "sage" => Some((16, 23, 18, alpha)),
                "rosewood" => Some((26, 17, 21, alpha)),
                "slate" => Some((15, 21, 30, alpha)),
                _ => Some((24, 20, 15, alpha)),
            }
        };

        if apply_acrylic(window, tint).is_err() {
            let dark = snapshot.theme != "light";
            let _ = apply_mica(window, Some(dark));
        }
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (window, snapshot);
    }
}

/// Toggle native glass, shadow, and click-through based on window focus:
/// unfocused = completely transparent + click-through everywhere except Logo/NyNus2Do,
/// focused = active frosted glass + full interaction.
pub fn apply_focus_glass(window: &WebviewWindow, focused: bool) {
    let snapshot = {
        let Ok(mut guard) = glass_state_lock().lock() else {
            return;
        };
        if guard.bootstrapped && guard.focused == focused && guard.applied_native == focused {
            return;
        }
        guard.bootstrapped = true;
        guard.focused = focused;
        guard.applied_native = focused;
        guard.clone()
    };

    let gen = HITTEST_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    wake_notify().notify_waiters();

    if focused {
        set_click_through(window, false);
    } else {
        set_click_through(window, true);
        let hit_win = window.clone();
        tauri::async_runtime::spawn(async move {
            let mut prev_cursor: Option<(i32, i32)> = None;
            let mut idle_ticks: u8 = 0;

            while HITTEST_GENERATION.load(Ordering::SeqCst) == gen {
                let notified = wake_notify().notified();
                let (visible, bx, by, bh, scale) = match glass_state_lock().lock() {
                    Ok(g) => (g.visible, g.bounds_x, g.bounds_y, g.bounds_h, g.scale),
                    Err(_) => break,
                };

                if !visible {
                    notified.await;
                    prev_cursor = None;
                    idle_ticks = 0;
                    continue;
                }

                if !hit_win.is_visible().unwrap_or(false) {
                    set_window_visible(false);
                    continue;
                }

                let mut sleep_ms = 240u64;
                if let Ok(cursor) = hit_win.cursor_position() {
                    let cur_pt = (cursor.x as i32, cursor.y as i32);
                    if prev_cursor == Some(cur_pt) {
                        idle_ticks = idle_ticks.saturating_add(1);
                    } else {
                        prev_cursor = Some(cur_pt);
                        idle_ticks = 0;
                    }

                    let rel_x = (cursor.x - bx as f64) / scale;
                    let rel_y = (cursor.y - by as f64) / scale;
                    let win_h = (bh as f64) / scale;
                    let (max_x, max_y) = if win_h < 120.0 {
                        (56.0, win_h)
                    } else {
                        (122.0, 44.0)
                    };

                    let over_brand =
                        rel_x >= 0.0 && rel_x <= max_x && rel_y >= 0.0 && rel_y <= max_y;
                    let near_brand = rel_x >= -110.0
                        && rel_x <= max_x + 110.0
                        && rel_y >= -110.0
                        && rel_y <= max_y + 110.0;

                    set_click_through(&hit_win, !over_brand);

                    if over_brand || near_brand {
                        sleep_ms = 70;
                    } else if idle_ticks >= 6 {
                        sleep_ms = 500;
                    }
                }

                tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
            }
        });
    }

    let win_clone = window.clone();
    let _ = window.run_on_main_thread(move || {
        apply_native_glass_on_main(&win_clone, &snapshot);
    });
}

/// Update stored glass appearance and re-apply native layer when focused.
pub fn apply_glass_appearance_inner(
    window: &WebviewWindow,
    theme: &str,
    style: &str,
    opacity: u8,
    palette: &str,
) {
    let should_reapply = {
        let Ok(mut guard) = glass_state_lock().lock() else {
            return;
        };
        #[cfg(target_os = "macos")]
        let native_changed = guard.theme != theme || guard.style != style;
        #[cfg(not(target_os = "macos"))]
        let native_changed = guard.theme != theme
            || guard.style != style
            || guard.opacity != opacity
            || guard.palette != palette;

        guard.theme = theme.to_string();
        guard.style = style.to_string();
        guard.opacity = opacity;
        guard.palette = palette.to_string();

        if guard.focused && (native_changed || !guard.applied_native) {
            guard.applied_native = true;
            Some(guard.clone())
        } else {
            None
        }
    };

    if let Some(snapshot) = should_reapply {
        let win_clone = window.clone();
        let _ = window.run_on_main_thread(move || {
            apply_native_glass_on_main(&win_clone, &snapshot);
        });
    }
}

/// Apply either "desktop" (pinned behind normal windows like a desktop widget)
/// or "floating" (always-on-top across workspaces).
pub fn apply_pin_mode(window: &WebviewWindow, mode: &str) -> Result<(), String> {
    let _ = window.set_visible_on_all_workspaces(true);
    match mode {
        "floating" => {
            window
                .set_always_on_bottom(false)
                .map_err(|e| format!("Failed to clear always_on_bottom: {e}"))?;
            window
                .set_always_on_top(true)
                .map_err(|e| format!("Failed to set always_on_top: {e}"))?;
        }
        _ => {
            window
                .set_always_on_top(false)
                .map_err(|e| format!("Failed to clear always_on_top: {e}"))?;
            window
                .set_always_on_bottom(true)
                .map_err(|e| format!("Failed to set always_on_bottom: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_pin_mode(window: WebviewWindow, mode: String) -> Result<(), String> {
    apply_pin_mode(&window, &mode)
}

#[tauri::command]
pub fn snap_top_right(window: WebviewWindow) -> Result<(), String> {
    position_top_right(&window);
    Ok(())
}

#[tauri::command]
pub fn set_mini_mode(window: WebviewWindow, mini: bool) -> Result<(), String> {
    let scale = window.scale_factor().unwrap_or(1.0);
    let current_w = window
        .outer_size()
        .map(|s| (s.width as f64) / scale)
        .unwrap_or(318.0);
    let current_h = window
        .outer_size()
        .map(|s| (s.height as f64) / scale)
        .unwrap_or(620.0);

    if mini {
        if current_h >= 240.0 {
            if let Ok(mut guard) = normal_height_lock().lock() {
                *guard = current_h;
            }
        }
        window
            .set_min_size(Some(Size::Logical(LogicalSize::new(260.0, 74.0))))
            .map_err(|e| format!("Failed to set mini min_size: {e}"))?;
        window
            .set_size(Size::Logical(LogicalSize::new(current_w.max(280.0), 86.0)))
            .map_err(|e| format!("Failed to shrink to mini size: {e}"))?;
    } else {
        let saved_h = normal_height_lock().lock().map(|g| *g).unwrap_or(620.0);
        window
            .set_min_size(Some(Size::Logical(LogicalSize::new(280.0, 440.0))))
            .map_err(|e| format!("Failed to restore min_size: {e}"))?;
        window
            .set_size(Size::Logical(LogicalSize::new(
                current_w.max(280.0),
                saved_h.max(500.0),
            )))
            .map_err(|e| format!("Failed to restore normal size: {e}"))?;
    }
    update_cached_bounds(&window);
    Ok(())
}

#[tauri::command]
pub fn get_autostart_enabled(app: tauri::AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
pub fn set_autostart_enabled(app: tauri::AppHandle, enabled: bool) -> Result<bool, String> {
    let autolaunch = app.autolaunch();
    if enabled {
        autolaunch
            .enable()
            .map_err(|e| format!("Không thể bật tự mở cùng máy: {e}"))?;
    } else {
        autolaunch
            .disable()
            .map_err(|e| format!("Không thể tắt tự mở cùng máy: {e}"))?;
    }
    Ok(autolaunch.is_enabled().unwrap_or(enabled))
}

#[tauri::command]
pub fn set_glass_appearance(
    window: WebviewWindow,
    theme: String,
    style: String,
    opacity: u8,
    palette: Option<String>,
) -> Result<(), String> {
    let pal = palette.unwrap_or_else(|| "ochre".to_string());
    apply_glass_appearance_inner(&window, &theme, &style, opacity, &pal);
    Ok(())
}

#[tauri::command]
pub fn set_glass_theme(window: WebviewWindow, theme: String) -> Result<(), String> {
    set_glass_appearance(window, theme, "clear".to_string(), 14, None)
}
