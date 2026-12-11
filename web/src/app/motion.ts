"use client";

import { type RefObject, useLayoutEffect } from "react";
import { flushSync } from "react-dom";

/**
 * Lets an element animate out after React removes it: a frozen copy is left
 * in its place, plays the "leaving" animation, then goes away. The copy
 * ignores taps, so nothing waits for it.
 */
export function useExitGhost(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = ref.current;
    return () => {
      if (!node) return;
      const rect = node.getBoundingClientRect(); // still on the page here
      if (!rect.width || !rect.height) return;
      const ghost = node.cloneNode(true) as HTMLElement;
      queueMicrotask(() => {
        if (node.isConnected) return; // not really removed (development re-runs)
        ghost.removeAttribute("open");
        ghost.removeAttribute("id");
        ghost.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
        ghost.classList.add("leaving");
        ghost.inert = true;
        ghost.setAttribute("aria-hidden", "true");
        Object.assign(ghost.style, {
          position: "fixed",
          inset: "auto",
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          margin: "0",
          transform: "none",
        });
        document.body.append(ghost);
        const done = () => ghost.remove();
        ghost.addEventListener("animationend", done);
        setTimeout(done, 500);
      });
    };
  }, [ref]);
}

/** How deep a hash is: "" or "#plan" is 0, "#recipes/ID" is 1, and so on. */
const depth = (hash: string) => (hash.replace(/^#/, "").match(/[/:]/g)?.length ?? 0) + (/^#settings/.test(hash) ? 1 : 0);
const section = (hash: string) => hash.replace(/^#/, "").split(/[/:]/)[0].replace(/^home$/, "");

/** Changes screens with a short transition: in from the right going deeper, back out to the right, a crossfade between tabs. */
export function changeScreen(from: string, to: string, update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (from === to || !doc.startViewTransition) return update();
  const a = depth(from);
  const b = depth(to);
  const way = b > a ? "deeper" : b < a ? "back" : section(from) === section(to) ? "deeper" : "tab";
  document.documentElement.dataset.nav = way;
  doc.startViewTransition(() => flushSync(update));
}
