mod calendar;
mod storage;
mod window_mode;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[cfg(target_os = "macos")]
const PRIMARY_MOD: Modifiers = Modifiers::SUPER;
#[cfg(not(target_os = "macos"))]
const PRIMARY_MOD: Modifiers = Modifiers::CONTROL;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let toggle_shortcut = Shortcut::new(Some(PRIMARY_MOD | Modifiers::SHIFT), Code::Space);
    let quick_add_shortcut = Shortcut::new(Some(PRIMARY_MOD | Modifiers::SHIFT), Code::KeyN);

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &toggle_shortcut {
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(false) {
                                window_mode::set_window_visible(false);
                                let _ = win.hide();
                            } else {
                                window_mode::set_window_visible(true);
                                let _ = win.set_ignore_cursor_events(false);
                                let _ = win.unminimize();
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    } else if shortcut == &quick_add_shortcut {
                        if let Some(win) = app.get_webview_window("main") {
                            window_mode::set_window_visible(true);
                            let _ = win.set_ignore_cursor_events(false);
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                            let _ = app.emit("focus-quick-add", ());
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            storage::load_app_data,
            storage::save_app_data,
            window_mode::set_pin_mode,
            window_mode::snap_top_right,
            window_mode::set_mini_mode,
            window_mode::get_autostart_enabled,
            window_mode::set_autostart_enabled,
            window_mode::set_glass_theme,
            window_mode::set_glass_appearance,
            calendar::get_oauth_status,
            calendar::connect_google_account,
            calendar::sync_calendar_events,
            calendar::upsert_google_event,
            calendar::delete_google_event,
        ])
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::Focused(focused) => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    window_mode::apply_focus_glass(&wv, *focused);
                }
            }
            tauri::WindowEvent::Moved(pos) => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    window_mode::update_cached_bounds(&wv);
                }
                if pos.x > -10000 && pos.y > -10000 {
                    let _ = window.app_handle().emit("window-moved", (pos.x, pos.y));
                }
            }
            tauri::WindowEvent::Resized(_) => {
                if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                    window_mode::update_cached_bounds(&wv);
                }
            }
            _ => {}
        })
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle().clone();
            let initial_data = storage::load_app_data_sync(&handle).unwrap_or_default();

            let _ = app.global_shortcut().register(toggle_shortcut);
            let _ = app.global_shortcut().register(quick_add_shortcut);

            if let Some(window) = app.get_webview_window("main") {
                let initially_focused = window.is_focused().unwrap_or(false);
                window_mode::init_glass_state(
                    &initial_data.settings.glass_theme,
                    &initial_data.settings.glass_style,
                    initial_data.settings.glass_opacity,
                    &initial_data.settings.color_palette,
                    initially_focused,
                );
                window_mode::apply_focus_glass(&window, initially_focused);
                let _ = window_mode::apply_pin_mode(&window, &initial_data.settings.pin_mode);
                window_mode::restore_or_position_top_right(
                    &window,
                    initial_data.settings.window_x,
                    initial_data.settings.window_y,
                );
                window_mode::update_cached_bounds(&window);
                window_mode::set_window_visible(window.is_visible().unwrap_or(true));
            }

            let toggle_item =
                MenuItem::with_id(app, "toggle", "Hiện / Ẩn", true, None::<&str>)?;
            let snap_item = MenuItem::with_id(
                app,
                "snap_top_right",
                "Đưa về góc phải trên",
                true,
                None::<&str>,
            )?;
            let desktop_item = MenuItem::with_id(
                app,
                "mode_desktop",
                "Ghim Desktop",
                true,
                None::<&str>,
            )?;
            let floating_item = MenuItem::with_id(
                app,
                "mode_floating",
                "Luôn nổi",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Thoát", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[
                    &toggle_item,
                    &snap_item,
                    &desktop_item,
                    &floating_item,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("nynus2do-tray")
                .menu(&menu)
                .tooltip("NyNus2Do — Todo & Pomodoro")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => {
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(true) {
                                window_mode::set_window_visible(false);
                                let _ = win.hide();
                            } else {
                                window_mode::set_window_visible(true);
                                let _ = win.set_ignore_cursor_events(false);
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                    "snap_top_right" => {
                        if let Some(win) = app.get_webview_window("main") {
                            window_mode::position_top_right(&win);
                            window_mode::set_window_visible(true);
                            let _ = win.show();
                            let _ = app.emit("window-position-reset", ());
                        }
                    }
                    "mode_desktop" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = window_mode::apply_pin_mode(&win, "desktop");
                            window_mode::set_window_visible(true);
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = app.emit("pin-mode-changed", "desktop");
                        }
                    }
                    "mode_floating" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = window_mode::apply_pin_mode(&win, "floating");
                            window_mode::set_window_visible(true);
                            let _ = win.set_ignore_cursor_events(false);
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                            let _ = app.emit("pin-mode-changed", "floating");
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(false) {
                                window_mode::set_window_visible(false);
                                let _ = win.hide();
                            } else {
                                window_mode::set_window_visible(true);
                                let _ = win.set_ignore_cursor_events(false);
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running GlassDo application");
}
