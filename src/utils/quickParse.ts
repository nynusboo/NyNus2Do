import type { RepeatRule } from "../types";
import { addDays, addMinutesToTime, getLocalDateStr } from "./date";

export interface ParsedQuickTodo {
  title: string;
  date: string;
  time?: string;
  endTime?: string;
  allDay: boolean;
  repeat: RepeatRule;
  hasParsedMeta: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toHHmm(hourStr: string, minStr?: string): string | null {
  const h = Number(hourStr);
  const m = minStr ? Number(minStr) : 0;
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return `${pad2(h)}:${pad2(m)}`;
}

function getNextWeekdayDate(targetJsDay: number, baseStr: string): string {
  const [y, m, d] = baseStr.split("-").map(Number);
  const base = new Date(y, m - 1, d);
  const cur = base.getDay();
  const delta = (targetJsDay - cur + 7) % 7 || 7;
  return addDays(baseStr, delta);
}

export function parseQuickTodoInput(raw: string, defaultDate: string): ParsedQuickTodo {
  const todayStr = getLocalDateStr();
  let working = raw.trim();
  let date = defaultDate || todayStr;
  let time: string | undefined;
  let endTime: string | undefined;
  let allDay = true;
  let repeat: RepeatRule = "none";
  let hasParsedMeta = false;

  // 1. Repeat keywords (check T2-T6 before weekday parsing!)
  const repeatRules: { regex: RegExp; rule: RepeatRule }[] = [
    { regex: /\b(?:t2\s*[-–]\s*t6|ngày\s+làm\s+việc)\b/i, rule: "weekdays" },
    { regex: /\b(?:hàng|mỗi|moi|hang)\s*(?:ngày|ngay)\b/i, rule: "daily" },
    { regex: /\b(?:hàng|mỗi|moi|hang)\s*(?:tuần|tuan)\b/i, rule: "weekly" },
  ];
  for (const item of repeatRules) {
    if (item.regex.test(working)) {
      repeat = item.rule;
      working = working.replace(item.regex, " ");
      hasParsedMeta = true;
      break;
    }
  }

  // 2. Time range: e.g. 14:30-15:30, 14h30-15h30, 9h-11h, 9:00 – 10:30
  const rangeRegex =
    /(?:^|\s)(?:lúc\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?)?\s*[-–]\s*(\d{1,2})(?::(\d{2})|h(\d{2})?)?(?=\s|$)/i;
  const rangeMatch = working.match(rangeRegex);
  if (rangeMatch && (rangeMatch[2] || rangeMatch[3] || /h|:/i.test(rangeMatch[0]))) {
    const start = toHHmm(rangeMatch[1], rangeMatch[2] ?? rangeMatch[3]);
    const end = toHHmm(rangeMatch[4], rangeMatch[5] ?? rangeMatch[6]);
    if (start && end) {
      time = start;
      endTime = end > start ? end : addMinutesToTime(start, 60);
      allDay = false;
      working = working.replace(rangeMatch[0], " ");
      hasParsedMeta = true;
    }
  }

  // 3. Single time: e.g. 14:30, 14h30, 18h, lúc 9h
  if (!time) {
    const singleTimeRegex =
      /(?:^|\s)(?:lúc\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?)(?=\s|$)/i;
    const singleMatch = working.match(singleTimeRegex);
    if (singleMatch) {
      const parsed = toHHmm(singleMatch[1], singleMatch[2] ?? singleMatch[3]);
      if (parsed) {
        time = parsed;
        endTime = addMinutesToTime(parsed, 60);
        allDay = false;
        working = working.replace(singleMatch[0], " ");
        hasParsedMeta = true;
      }
    }
  }

  // 4. Relative & explicit Vietnamese dates
  const datePatterns: { regex: RegExp; resolve: (m: RegExpMatchArray) => string | null }[] = [
    { regex: /\b(?:hôm\s+nay|hom\s+nay)\b/i, resolve: () => todayStr },
    { regex: /\b(?:ngày\s+kia|ngay\s+kia|mốt|mot)\b/i, resolve: () => addDays(todayStr, 2) },
    { regex: /\b(?:ngày\s+mai|ngay\s+mai|mai)\b/i, resolve: () => addDays(todayStr, 1) },
    {
      regex: /(?:^|\s)(?:thứ\s*([2-7])|t([2-7])|cn|chủ\s+nhật)(?=\s|$)/i,
      resolve: (m) => {
        const dNum = m[1] || m[2];
        if (dNum) {
          const jsDay = Number(dNum) - 1; // T2 -> 1 .. T7 -> 6
          return getNextWeekdayDate(jsDay, todayStr);
        }
        return getNextWeekdayDate(0, todayStr);
      },
    },
    {
      regex: /(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$)/,
      resolve: (m) => {
        const day = Number(m[1]);
        const month = Number(m[2]);
        if (day < 1 || day > 31 || month < 1 || month > 12) return null;
        const now = new Date();
        let year = now.getFullYear();
        let candidate = new Date(year, month - 1, day);
        if (candidate.getMonth() !== month - 1) return null;
        const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (candidate < todayMidnight) {
          year += 1;
          candidate = new Date(year, month - 1, day);
        }
        return getLocalDateStr(candidate);
      },
    },
  ];

  for (const dp of datePatterns) {
    const match = working.match(dp.regex);
    if (match) {
      const resolved = dp.resolve(match);
      if (resolved) {
        date = resolved;
        working = working.replace(match[0], " ");
        hasParsedMeta = true;
        break;
      }
    }
  }

  const cleanedTitle = working.replace(/\s+/g, " ").trim();
  return {
    title: cleanedTitle || raw.trim(),
    date,
    time,
    endTime,
    allDay,
    repeat,
    hasParsedMeta,
  };
}
