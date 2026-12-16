import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { AccountSyncError, CalendarAccount } from "../types";
import { isTauriRuntime } from "../hooks/useAppState";

interface CalendarSettingsModalProps {
  open: boolean;
  onClose: () => void;
  accounts: CalendarAccount[];
  syncing: boolean;
  syncErrors: AccountSyncError[];
  lastSyncedAt: string | null;
  autoSyncGoogle: boolean;
  onToggleAutoSync: (enabled: boolean) => void;
  onAddAccount: (account: CalendarAccount) => void;
  onToggleAccount: (id: string) => void;
  onRemoveAccount: (id: string) => void;
  onSyncNow: () => void;
}

const COLOR_SWATCHES = ["#D9A441", "#E07A5F", "#84A98C", "#C89B6E", "#B5838D", "#E2B76B"];

function GoogleLogo() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function CalendarSettingsModal({
  open,
  onClose,
  accounts,
  syncing,
  syncErrors,
  lastSyncedAt,
  autoSyncGoogle,
  onToggleAutoSync,
  onAddAccount,
  onToggleAccount,
  onRemoveAccount,
  onSyncNow,
}: CalendarSettingsModalProps) {
  const [showIcalFallback, setShowIcalFallback] = useState(false);
  const [connectingOAuth, setConnectingOAuth] = useState(false);

  const [icalEmail, setIcalEmail] = useState("");
  const [icalUrl, setIcalUrl] = useState("");
  const [icalColor, setIcalColor] = useState(COLOR_SWATCHES[0]);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!open) return null;

  const startGoogleBrowserLogin = async () => {
    if (!isTauriRuntime()) {
      setFeedback({
        ok: false,
        msg: "Hãy bấm trong cửa sổ app NyNus2Do trên màn hình để mở trình duyệt đăng nhập Google.",
      });
      return;
    }

    setConnectingOAuth(true);
    setFeedback(null);
    try {
      const account = await invoke<CalendarAccount>("connect_google_account", {
        clientId: null,
        clientSecret: null,
      });
      onAddAccount(account);
      setFeedback({ ok: true, msg: `Đã liên kết ${account.email}` });
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes("GOOGLE_CLIENT_ID") || raw.includes("Client ID")) {
        setFeedback({
          ok: false,
          msg: "Chưa cấu hình NYNUS2DO_GOOGLE_CLIENT_ID trong file .env của ứng dụng.",
        });
      } else {
        setFeedback({ ok: false, msg: raw });
      }
    } finally {
      setConnectingOAuth(false);
    }
  };

  const handleAddIcal = (e: React.FormEvent) => {
    e.preventDefault();
    const email = icalEmail.trim();
    const url = icalUrl.trim();
    if (!email || !url) {
      setFeedback({ ok: false, msg: "Vui lòng nhập đầy đủ Email và link iCal (.ics)." });
      return;
    }
    onAddAccount({
      id: `ical_${Date.now()}`,
      email,
      color: icalColor,
      kind: "ical_url",
      icsUrl: url,
      enabled: true,
    });
    setIcalEmail("");
    setIcalUrl("");
    setFeedback({ ok: true, msg: `Đã thêm lịch ${email}` });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 bg-black/45 backdrop-blur-xs">
      <div className="tx-popover w-full max-w-[294px] max-h-[90vh] rounded-[22px] p-3.5 flex flex-col gap-3 overflow-y-auto glass-scroll">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Google Calendar</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="liquid-pill w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Primary 1-Click Google Sign-In */}
        <button
          type="button"
          onClick={startGoogleBrowserLogin}
          disabled={connectingOAuth}
          className="w-full h-10 rounded-2xl bg-[#FFFDF8] text-stone-900 font-semibold text-xs shadow-md hover:bg-[#F7F1E3] active:scale-[0.99] disabled:opacity-60 transition flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <GoogleLogo />
          <span>
            {connectingOAuth
              ? "Đang mở trình duyệt chọn tài khoản Google..."
              : accounts.length > 0
                ? "Thêm tài khoản Google khác"
                : "Tiếp tục với Google"}
          </span>
        </button>

        {/* Connected accounts list */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
            <span>Đã liên kết ({accounts.length})</span>
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={syncing}
                className="inline-flex items-center gap-1 text-[var(--accent)] disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
                <span>Đồng bộ ngay</span>
              </button>
            )}
          </div>

          {accounts.length === 0 ? (
            <div className="tx-card p-3 text-[11px] text-[var(--text-muted)] text-center">
              Chưa liên kết Gmail nào.
            </div>
          ) : (
            <div className="space-y-1.5">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="tx-card px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: acc.color }}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{acc.email}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {acc.kind === "google_oauth" ? "Đăng nhập Google" : "Link iCal"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={acc.enabled}
                      data-checked={acc.enabled}
                      onClick={() => onToggleAccount(acc.id)}
                      className="tx-switch"
                    >
                      <span className="tx-switch__thumb" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveAccount(acc.id)}
                      className="text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                      title="Gỡ tài khoản"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {lastSyncedAt && (
            <p className="text-[10px] text-[var(--text-muted)] tabular-nums">
              Đồng bộ gần nhất: {new Date(lastSyncedAt).toLocaleTimeString("vi-VN")}
            </p>
          )}

          {accounts.some((a) => a.kind === "google_oauth") && (
            <div className="tx-card px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium">Tự động ghi lên Google Calendar</span>
              <button
                type="button"
                role="switch"
                aria-checked={autoSyncGoogle}
                data-checked={autoSyncGoogle}
                onClick={() => onToggleAutoSync(!autoSyncGoogle)}
                className="tx-switch"
              >
                <span className="tx-switch__thumb" />
              </button>
            </div>
          )}
        </div>

        {/* Optional collapsed iCal link fallback */}
        <div className="border-t border-[var(--glass-line)] pt-2">
          <button
            type="button"
            onClick={() => setShowIcalFallback((v) => !v)}
            className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
          >
            {showIcalFallback ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span>Link iCal (.ics)</span>
          </button>

          {showIcalFallback && (
            <form onSubmit={handleAddIcal} className="mt-2 space-y-2 text-xs">
              <input
                type="email"
                value={icalEmail}
                onChange={(e) => setIcalEmail(e.target.value)}
                placeholder="Email hiển thị (vd: ten@gmail.com)"
                className="w-full liquid-pill rounded-xl px-2.5 py-1.5 text-xs bg-transparent outline-none"
              />
              <input
                type="url"
                value={icalUrl}
                onChange={(e) => setIcalUrl(e.target.value)}
                placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                className="w-full liquid-pill rounded-xl px-2.5 py-1.5 text-xs bg-transparent outline-none"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {COLOR_SWATCHES.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setIcalColor(color)}
                      className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                        icalColor === color ? "scale-125 ring-2 ring-white/80" : ""
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-3 py-1 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] font-semibold text-xs cursor-pointer"
                >
                  Thêm
                </button>
              </div>
            </form>
          )}
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-2.5 py-2 text-[11px] flex items-start gap-1.5 ${
              feedback.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
            }`}
          >
            {feedback.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
        )}

        {syncErrors.length > 0 && (
          <div className="space-y-1">
            {syncErrors.map((err) => (
              <div
                key={err.accountId}
                className="rounded-xl px-2.5 py-1.5 text-[11px] bg-rose-500/15 text-rose-300"
              >
                <strong>{err.email}:</strong> {err.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
