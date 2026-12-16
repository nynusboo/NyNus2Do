import { useCallback, useEffect, useRef, useState } from "react";
import type { PomodoroPhase } from "../types";
import { playGlassChime, sendDesktopNotification } from "../utils/sound";

interface UsePomodoroOptions {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  onFocusComplete?: (taskId: string | null) => void;
}

async function notifyPhaseComplete(phase: PomodoroPhase) {
  const title = "NyNus2Do Pomodoro";
  const body =
    phase === "focus"
      ? "Hoàn thành phiên tập trung! Hãy nghỉ ngơi một chút."
      : "Hết giờ nghỉ — sẵn sàng cho phiên tập trung tiếp theo.";
  await sendDesktopNotification(title, body);
}

export function usePomodoro({
  focusMin,
  shortBreakMin,
  longBreakMin,
  onFocusComplete,
}: UsePomodoroOptions) {
  const [phase, setPhase] = useState<PomodoroPhase>("focus");
  const [secondsLeft, setSecondsLeft] = useState(focusMin * 60);
  const [running, setRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState(0);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [linkedTaskTitle, setLinkedTaskTitle] = useState<string | null>(null);

  const onFocusCompleteRef = useRef(onFocusComplete);
  onFocusCompleteRef.current = onFocusComplete;

  const getPhaseDuration = useCallback(
    (target: PomodoroPhase) => {
      if (target === "focus") return focusMin * 60;
      if (target === "shortBreak") return shortBreakMin * 60;
      return longBreakMin * 60;
    },
    [focusMin, shortBreakMin, longBreakMin]
  );

  useEffect(() => {
    if (!running) {
      setSecondsLeft(getPhaseDuration(phase));
    }
  }, [focusMin, shortBreakMin, longBreakMin, phase, running, getPhaseDuration]);

  const advancePhase = useCallback(
    (fromCompletion: boolean) => {
      if (phase === "focus") {
        if (fromCompletion) {
          onFocusCompleteRef.current?.(linkedTaskId);
        }
        const nextCount = completedSessions + (fromCompletion ? 1 : 0);
        if (fromCompletion) {
          setCompletedSessions(nextCount);
        }
        const nextPhase: PomodoroPhase = nextCount > 0 && nextCount % 4 === 0 ? "longBreak" : "shortBreak";
        setPhase(nextPhase);
        setSecondsLeft(getPhaseDuration(nextPhase));
      } else {
        setPhase("focus");
        setSecondsLeft(getPhaseDuration("focus"));
      }
      setRunning(false);
    },
    [phase, completedSessions, linkedTaskId, getPhaseDuration]
  );

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          playGlassChime();
          notifyPhaseComplete(phase);
          window.setTimeout(() => advancePhase(true), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, phase, advancePhase]);

  const switchPhase = useCallback(
    (next: PomodoroPhase) => {
      setRunning(false);
      setPhase(next);
      setSecondsLeft(getPhaseDuration(next));
    },
    [getPhaseDuration]
  );

  const toggleRun = useCallback(() => {
    setRunning((r) => !r);
  }, []);

  const reset = useCallback(() => {
    setRunning(false);
    setSecondsLeft(getPhaseDuration(phase));
  }, [phase, getPhaseDuration]);

  const focusOnTask = useCallback(
    (taskId: string, title: string) => {
      setLinkedTaskId(taskId);
      setLinkedTaskTitle(title);
      setPhase("focus");
      setSecondsLeft(getPhaseDuration("focus"));
      setRunning(true);
    },
    [getPhaseDuration]
  );

  const clearLinkedTask = useCallback(() => {
    setLinkedTaskId(null);
    setLinkedTaskTitle(null);
  }, []);

  const totalSeconds = getPhaseDuration(phase);
  const progress = totalSeconds > 0 ? 1 - secondsLeft / totalSeconds : 0;

  return {
    phase,
    secondsLeft,
    totalSeconds,
    progress,
    running,
    completedSessions,
    linkedTaskId,
    linkedTaskTitle,
    toggleRun,
    reset,
    skip: () => advancePhase(false),
    switchPhase,
    focusOnTask,
    clearLinkedTask,
  };
}
