import type { RepeatRule } from "../types";

export function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(baseDateStr: string, offset: number): string {
  const [y, m, d] = baseDateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offset);
  return getLocalDateStr(dt);
}

export function formatHeaderDate(date: Date): string {
  const weekdays = [
    "Chủ Nhật",
    "Thứ Hai",
    "Thứ Ba",
    "Thứ Tư",
    "Thứ Năm",
    "Thứ Sáu",
    "Thứ Bảy",
  ];
  const dayName = weekdays[date.getDay()];
  const day = date.getDate();
  const month = date.getMonth() + 1;
  return `${dayName}, ${day} Thg ${month}`;
}

export function formatDaySectionLabel(dateStr: string, todayStr: string): string {
  if (dateStr === todayStr) return "Hôm nay";
  if (dateStr === addDays(todayStr, 1)) return "Ngày mai";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const weekdays = [
    "Chủ Nhật",
    "Thứ Hai",
    "Thứ Ba",
    "Thứ Tư",
    "Thứ Năm",
    "Thứ Sáu",
    "Thứ Bảy",
  ];
  return `${weekdays[dt.getDay()]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

export function formatClockTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function extractLocalDateFromIso(iso: string): string {
  if (iso.length >= 10 && !iso.includes("Z") && !iso.includes("+") && iso.length === 19) {
    return iso.slice(0, 10);
  }
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return getLocalDateStr(dt);
}

export function extractLocalTimeFromIso(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(11, 16);
  return formatClockTime(dt);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function addMinutesToTime(hhmm: string, mins: number): string {
  const total = Math.min(23 * 60 + 59, Math.max(0, timeToMinutes(hhmm) + mins));
  const h = String(Math.floor(total / 60)).padStart(2, "0");
  const m = String(total % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export function getSmartDefaultTimeRange(now: Date = new Date()): { start: string; end: string } {
  const curMins = now.getHours() * 60 + now.getMinutes();
  const nextSlot = Math.min(23 * 60, Math.ceil((curMins + 15) / 30) * 30);
  const startH = String(Math.floor(nextSlot / 60)).padStart(2, "0");
  const startM = String(nextSlot % 60).padStart(2, "0");
  const start = `${startH}:${startM}`;
  return { start, end: addMinutesToTime(start, 60) };
}

export function getNextRepeatDate(dateStr: string, repeat: RepeatRule): string | null {
  if (repeat === "daily") return addDays(dateStr, 1);
  if (repeat === "weekly") return addDays(dateStr, 7);
  if (repeat === "weekdays") {
    let next = addDays(dateStr, 1);
    for (let i = 0; i < 7; i++) {
      const [y, m, d] = next.split("-").map(Number);
      const day = new Date(y, m - 1, d).getDay();
      if (day >= 1 && day <= 5) return next;
      next = addDays(next, 1);
    }
    return next;
  }
  return null;
}
