"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { goTo } from "@/lib/nav";

const TABS = [
  {
    section: "", // the home screen
    name: "Today",
    icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2m0 15v2m9.5-9.5h-2m-15 0h-2m16.2-6.7l-1.4 1.4M6.7 17.3l-1.4 1.4m13.4 0l-1.4-1.4M6.7 6.7L5.3 5.3",
  },
  {
    section: "plan",
    name: "Plan",
    icon: "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10.5h16M8 3.5V7m8-3.5V7",
  },
  { section: "shopping", name: "Shop", icon: "M3 4h2.5l2.2 11h10.6L20.5 7H6.2M9 20h.01M17 20h.01" },
  { section: "recipes", name: "Cook", icon: "M12 7c-2-1.5-4.5-2-8.5-2v13c4 0 6.5.5 8.5 2 2-1.5 4.5-2 8.5-2V5c-4 0-6.5.5-8.5 2zm0 0v13" },
];

type MenuProps = { kind: "tablet" | "phone"; section: string; inside: boolean };

/** Down the side of the tablet, along the bottom of a phone. Slides away on screens further in. */
export function Menu({ kind, section, inside }: MenuProps) {
  const at = TABS.findIndex((t) => t.section === section);
  // The first screen comes from the address after loading, so nothing slides until then.
  const [still, setStill] = useState(true);
  useEffect(() => {
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setStill(false))));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <nav className={`${kind === "tablet" ? "rail" : "tabs"}${inside ? " away" : ""}${still ? " still" : ""}`} aria-label="Home Hub" style={{ "--at": at } as CSSProperties}>
      <i aria-hidden />
      {TABS.map((tab) => (
        <button key={tab.name} aria-current={tab.section === section ? "page" : undefined} onClick={() => goTo(tab.section)}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d={tab.icon} />
          </svg>
          {tab.name}
        </button>
      ))}
    </nav>
  );
}

/** First in the header of every screen without tabs. */
export function Back({ onClick = () => window.history.back() }: { onClick?: () => void }) {
  return <button className="arrow back" aria-label="Back" onClick={onClick} />;
}
