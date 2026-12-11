"use client";

import { useEffect, useRef, useState } from "react";
import { dayOf } from "@/lib/days";
import { getLauncher } from "@/lib/launcher";
import { goTo } from "@/lib/nav";
import { type Meal, SLOTS } from "@/lib/types";
import { mealsAt, names, SLOT_NAMES } from "./meals";
import { useExitGhost } from "./motion";

const IDLE_MS = 3 * 60_000;
/** Screens that may go ambient after a while: the four tabs, with nothing open. */
const RESTING = /^(#plan|#shopping|#recipes)?$/;

const isNight = (now: Date) => now.getHours() >= 21 || now.getHours() < 6;
const brightness = (level: number) => getLauncher()?.brightness?.(level);

/**
 * The tablet's calm screen: after 3 minutes untouched on a tab, it shows Today
 * as a dim clock and meals. The first touch only wakes it.
 */
export function useAmbient(enabled: boolean) {
  const [on, setOn] = useState(false);
  const last = useRef(Date.now());

  useEffect(() => {
    if (!enabled) return;
    brightness(-1); // a reload during ambient left the screen dim
    const idleMs = Number(localStorage.getItem("hh-idle-ms")) || IDLE_MS; // shorter in testing
    const touched = () => {
      last.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, touched, { capture: true, passive: true }));
    const check = setInterval(() => {
      const busy = document.querySelector("dialog[open], .popover, .menu, .gate");
      if (Date.now() - last.current < idleMs || busy || !RESTING.test(window.location.hash)) return;
      if (window.location.hash) goTo("");
      setOn(true);
    }, Math.min(15_000, idleMs / 2));
    return () => {
      events.forEach((e) => window.removeEventListener(e, touched, { capture: true }));
      clearInterval(check);
    };
  }, [enabled]);

  const wake = () => {
    last.current = Date.now();
    setOn(false);
  };
  return [enabled && on, wake] as const;
}

export function Ambient({ meals, onWake }: { meals: Meal[]; onWake: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useExitGhost(ref);
  const [now, setNow] = useState(() => new Date());
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const night = isNight(now);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 10_000);
    // Moves a little every 5 minutes so the same pixels aren't lit all day.
    const drift = setInterval(() => setShift({ x: Math.round(Math.random() * 24 - 12), y: Math.round(Math.random() * 24 - 12) }), 5 * 60_000);
    return () => {
      clearInterval(tick);
      clearInterval(drift);
    };
  }, []);

  useEffect(() => {
    brightness(night ? 0.05 : 0.3);
  }, [night]);
  useEffect(() => () => void brightness(-1), []);

  const today = dayOf(now);
  return (
    <div ref={ref} className={night ? "ambient night" : "ambient"} role="button" aria-label="Wake" onClick={onWake}>
      <div style={{ translate: `${shift.x}px ${shift.y}px` }}>
        <time>{now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/, "")}</time>
        <p>{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
        <ul>
          {SLOT_NAMES.map((slot) => {
            const dishes = mealsAt(meals, { date: today, slot });
            return dishes.length ? (
              <li key={slot}>
                <small>{SLOTS[slot]}</small>
                {names(dishes)}
              </li>
            ) : null;
          })}
        </ul>
      </div>
    </div>
  );
}
