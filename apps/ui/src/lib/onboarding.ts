import { useSyncExternalStore } from "react";
import { trackOnboardingClosed } from "@/lib/usage";

const KEY_DONE = "tavern.onboarding.v1";

function readDone(): boolean {
  try {
    return localStorage.getItem(KEY_DONE) === "1";
  } catch {
    return false;
  }
}

function writeDone(done: boolean) {
  try {
    if (done) localStorage.setItem(KEY_DONE, "1");
    else localStorage.removeItem(KEY_DONE);
  } catch {
    /* ignore */
  }
}

export interface OnboardingState {
  open: boolean;
  step: number;
  done: boolean;
}

let state: OnboardingState = {
  open: false,
  step: 0,
  done: readDone(),
};

const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function isOnboardingDone(): boolean {
  return readDone();
}

export function markOnboardingDone() {
  writeDone(true);
  state = { ...state, done: true };
  emit();
}

export function useOnboardingState(): OnboardingState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
  );
}

export function openOnboarding(step = 0) {
  state = { ...state, open: true, step: Math.max(0, Math.min(3, step)) };
  emit();
}

export function setOnboardingStep(step: number) {
  state = { ...state, step: Math.max(0, Math.min(3, step)) };
  emit();
}

export function closeOnboarding(markDone = false) {
  if (state.open) trackOnboardingClosed(state.step);
  if (markDone) writeDone(true);
  state = { ...state, open: false, ...(markDone ? { done: true } : {}) };
  emit();
}
