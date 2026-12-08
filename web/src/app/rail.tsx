"use client";

import { goTo } from "@/lib/nav";

const ITEMS = [
  { section: "", name: "Home", icon: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" },
  { section: "recipes", name: "Recipes", icon: "M12 7c-2-1.5-4.5-2-8.5-2v13c4 0 6.5.5 8.5 2 2-1.5 4.5-2 8.5-2V5c-4 0-6.5.5-8.5 2zm0 0v13" },
  { section: "settings", name: "Settings", icon: "M4 8h8m5 0h3M4 16h3m5 0h8M14.5 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM9.5 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" },
];

/** The tablet's menu. */
export function Rail({ current }: { current: string }) {
  return (
    <nav className="rail" aria-label="Home Hub">
      {ITEMS.map(({ section, name, icon }) => (
        <button key={name} aria-current={section === current ? "page" : undefined} onClick={() => goTo(section)}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d={icon} />
          </svg>
          {name}
        </button>
      ))}
    </nav>
  );
}
