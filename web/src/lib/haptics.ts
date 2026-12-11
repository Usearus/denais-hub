import { getLauncher } from "./launcher";

/** tick: a small change you made. confirm: saved or added. reject: failed, or a destructive warning. */
export type Haptic = "tick" | "confirm" | "reject";

const KEY = "hh-vibration";
const PATTERNS: Record<Haptic, number | number[]> = { tick: 10, confirm: 20, reject: [30, 60, 30] };

/** The tablet's launcher (version 6 on) or Chrome on Android. Not Safari, and not older launchers. */
export function canVibrate() {
  if (typeof window === "undefined") return false;
  const launcher = getLauncher();
  if (launcher) return !!launcher.haptic;
  return "vibrate" in navigator;
}

export const vibrationOn = () => typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "off";
export const setVibration = (on: boolean) => localStorage.setItem(KEY, on ? "on" : "off");

export function haptic(kind: Haptic) {
  if (!canVibrate() || !vibrationOn()) return;
  const launcher = getLauncher();
  try {
    if (launcher?.haptic) launcher.haptic(kind);
    else navigator.vibrate(PATTERNS[kind]);
  } catch {
    // Vibration is a nicety; never let it break a tap.
  }
}
