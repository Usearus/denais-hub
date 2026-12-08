"use client";

import { goTo } from "@/lib/nav";

const CALENDAR = "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10.5h16M8 3.5V7m8-3.5V7";
const BOOK = "M12 7c-2-1.5-4.5-2-8.5-2v13c4 0 6.5.5 8.5 2 2-1.5 4.5-2 8.5-2V5c-4 0-6.5.5-8.5 2zm0 0v13";
const SLIDERS = "M4 8h8m5 0h3M4 16h3m5 0h8M14.5 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM9.5 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z";
const CART = "M3 4h2.5l2.2 11h10.6L20.5 7H6.2M9 20h.01M17 20h.01";

const ITEMS = [
  { section: "", name: "Home", icon: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" },
  { section: "recipes", name: "Recipes", icon: BOOK },
  { section: "plan", name: "Meal plan", icon: CALENDAR },
  { section: "shopping", name: "Shopping", icon: CART },
  { section: "settings", name: "Settings", icon: SLIDERS },
];

const TABS = [
  { section: "", name: "Shopping", icon: CART },
  {
    section: "today",
    name: "Today",
    icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2m0 15v2m9.5-9.5h-2m-15 0h-2m16.2-6.7l-1.4 1.4M6.7 17.3l-1.4 1.4m13.4 0l-1.4-1.4M6.7 6.7L5.3 5.3",
  },
  { section: "plan", name: "Meal plan", icon: CALENDAR },
  { section: "recipes", name: "Recipes", icon: BOOK },
  { section: "settings", name: "Settings", icon: SLIDERS },
];

type MenuProps = { kind: "tablet" | "phone"; current: string };

/** Down the side of the tablet, along the bottom of a phone. The home screen's section is "". */
export function Menu({ kind, current }: MenuProps) {
  const items = kind === "tablet" ? ITEMS : TABS;
  return (
    <nav className={kind === "tablet" ? "rail" : "tabs"} aria-label="Home Hub">
      {items.map(({ section, name, icon }) => (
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
