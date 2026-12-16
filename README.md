<div align="center">
  <img src="public/favicon.png" alt="NyNus2Do" width="84" height="84" />
  <h1>NyNus2Do</h1>
  <p>
    <strong>Ultra-lightweight Liquid Glass Desktop Todo, Google Calendar &amp; Pomodoro Widget</strong><br />
    for <strong>macOS</strong> &amp; <strong>Windows</strong> — built with Tauri v2, Rust &amp; Preact
  </p>
  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Rust-native--tls-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://img.shields.io/badge/Preact-11-673AB8?style=flat-square&logo=preact&logoColor=white" alt="Preact" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/macOS_%7C_Windows-Cross--Platform-D9A441?style=flat-square" alt="macOS and Windows" />
    <img src="https://img.shields.io/badge/License-MIT-84A98C?style=flat-square" alt="MIT License" />
  </p>
</div>

---

## Highlights

- **Native Apple Liquid Glass & Click-Through Transparency**
  - Uses native `NSGlassEffectView` on macOS 26+ (falling back to `NSVisualEffectView`) and `Acrylic` / `Mica` on Windows.
  - **Idle (Unfocused):** Turns crystal-transparent and **click-through** (`set_ignore_cursor_events`) across the schedule list so desktop icons and apps underneath remain directly clickable.
  - **Wake (Focused):** Hovering and clicking the **Logo / `NyNus2Do`** header wakes the frosted panel for crisp, high-contrast editing.
- **Desktop Pin Modes & Dock-Free Menu Bar**
  - Switch between **Desktop Widget** (`always_on_bottom`) and **Always-on-Top Floating** (`always_on_top`) from the header or system tray.
  - Runs quietly as a macOS Menu Bar accessory (`ActivationPolicy::Accessory`) / Windows tray widget (`skipTaskbar: true`).
  - Automatically docks flush top-right on first launch and remembers dragged positions across launches (plus **Đưa về góc phải trên** in the tray menu).
- **2-Way Google Calendar Sync & `.ics` Feeds**
  - One-click browser Google OAuth 2.0 (PKCE loopback) supporting multiple Gmail accounts — no manual token copying.
  - Creating, editing, rescheduling, or deleting synced tasks pushes changes back to Google Calendar (`calendar.events`), and existing Google Calendar events can be clicked to edit or delete directly.
- **Fast Schedule Flow & Smart Quick Add**
  - Continuous Google Calendar-style scrollable day feed with compact single-line rows for empty days and a 1-click **Dời sang hôm nay** banner for overdue tasks.
  - Natural Vietnamese quick parsing while typing, e.g. `Họp nhóm 14:30-15:30 mai`, `Đi tập 18h hàng ngày`, `Review t2-t6`.
  - Clean Add/Edit popup with inline mini-calendar, **Nguyên ngày** switch, Start → End time presets (`+30p`, `+1g`, `+2g`), and recurring schedules (`Không / Ngày / T2–T6 / Tuần`).
- **Pomodoro, Mini-Mode & Reminders**
  - Icon-only `Lịch` ↔ `Pomodoro` toggle (double-click Calendar to jump back to today).
  - Compact **Mini-Mode** bar showing the active Pomodoro countdown or your next task today.
  - Pre-event desktop notifications + subtle chime (`Tắt / 5p / 10p / 15p`) and **Autostart** at login.
- **Warm Glass Palettes**
  - Default **Vàng đất (Ochre)** UI + 5 selectable glass themes (`Ochre`, `Terracotta`, `Sage`, `Rosewood`, `Slate`) in Dark/Light mode and 4 task card palettes (`Warm`, `Sunset`, `Earth`, `Pastel`).

---

## Keyboard Shortcuts & Gestures

| Action | macOS | Windows |
| --- | --- | --- |
| Show / Hide Widget | `⌘ + ⇧ + Space` | `Ctrl + Shift + Space` |
| Focus Quick Add | `⌘ + ⇧ + N` | `Ctrl + Shift + N` |
| Wake Click-Through Widget | Click **Logo / `NyNus2Do`** | Click **Logo / `NyNus2Do`** |
| Jump Back to Today | Double-click Calendar icon | Double-click Calendar icon |

---

## Lightweight Metrics (macOS Release Build)

| Metric | Measured Value |
| --- | --- |
| Bundle Size (`NyNus2Do.app`) | **~3.15 MiB** (`3.0 MB` binary via `LTO + opt-level="z" + strip + native-tls`) |
| Frontend JS Bundle | **121.41 kB** (**35.23 kB** gzip via Preact) |
| Background Idle CPU | **0.0%** across host + WebKit helpers (adaptive hit-test & `Notify` sleep when hidden) |

---

## Development & Build

### Prerequisites

- **Node.js** 20+ & **pnpm**
- **Rust** stable toolchain (`cargo`, `rustc`)
- **Tauri v2** system prerequisites ([macOS / Windows guide](https://v2.tauri.app/start/prerequisites/))

### 1. Google OAuth Setup (Optional for 1-Click Gmail Login)

Create a Desktop App OAuth client in Google Cloud Console with **Google Calendar API** enabled (`calendar.events` & `userinfo.email` scopes), then copy `.env.example` to `.env`:

```bash
cp .env.example .env
# Fill NYNUS2DO_GOOGLE_CLIENT_ID and NYNUS2DO_GOOGLE_CLIENT_SECRET
```

### 2. Run Locally

```bash
pnpm install
pnpm tauri dev
```

### 3. Build Release Bundle

```bash
set -a && [ -f .env ] && source .env && set +a
pnpm tauri build --bundles app
```

The standalone bundle is generated at `src-tauri/target/release/bundle/macos/NyNus2Do.app` (or `src-tauri/target/release/bundle/` on Windows).

---

## License

[MIT](LICENSE) © 2026 NyNus
