import { type PointerEvent, type SyntheticEvent, useEffect, useRef, useState } from "react";

type Start<T> = { item: T; x: number; y: number; live: boolean; moved: boolean; frame?: number; timer?: ReturnType<typeof setTimeout> };

/**
 * Hold and drag with a finger, or just drag with a mouse. A quick swipe still scrolls and a tap
 * still taps. Drop targets have a `data-drop` attribute, and `over` is the one under the finger.
 */
export function useDrag<T>(onDrop: (item: T, target: string) => void) {
  const area = useRef<HTMLDivElement>(null);
  const start = useRef<Start<T> | null>(null);
  const dropped = useRef(false);
  const [drag, setDrag] = useState<{ item: T; x: number; y: number; over?: string } | null>(null);

  useEffect(() => {
    const element = area.current;
    // Has to be there before the touch begins, or the browser scrolls instead.
    const hold = (event: TouchEvent) => {
      if (start.current?.live) event.preventDefault();
    };
    element?.addEventListener("touchmove", hold, { passive: false });
    return () => {
      element?.removeEventListener("touchmove", hold);
      clearTimeout(start.current?.timer);
      cancelAnimationFrame(start.current?.frame ?? 0);
    };
  }, []);

  const targetAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop;

  /** Scrolls the page while something is held near its top or bottom. */
  function follow(mine: Start<T>, x: number, y: number) {
    cancelAnimationFrame(mine.frame ?? 0);
    setDrag({ item: mine.item, x, y, over: targetAt(x, y) });
    const by = y < 100 ? -8 : y > window.innerHeight - 120 ? 8 : 0;
    if (!by) return;
    mine.frame = requestAnimationFrame(() => {
      const before = window.scrollY;
      window.scrollBy(0, by);
      if (window.scrollY !== before) follow(mine, x, y);
    });
  }

  function end() {
    clearTimeout(start.current?.timer);
    cancelAnimationFrame(start.current?.frame ?? 0);
    start.current = null;
    setDrag(null);
  }

  const bind = (item: T) => ({
    onPointerDown(event: PointerEvent) {
      if (event.button || !event.isPrimary) return;
      const { clientX: x, clientY: y } = event;
      const mine: Start<T> = { item, x, y, live: false, moved: false };
      start.current = mine;
      if (event.pointerType === "mouse") return;
      mine.timer = setTimeout(() => {
        mine.live = true;
        setDrag({ item, x, y, over: targetAt(x, y) }); // scrolling waits for a move
      }, 250);
    },
    onPointerMove(event: PointerEvent) {
      const mine = start.current;
      if (!mine) return;
      const { clientX: x, clientY: y } = event;
      const far = Math.hypot(x - mine.x, y - mine.y) > 8;
      if (!mine.live) {
        if (!far) return;
        if (event.pointerType !== "mouse") return end();
        event.currentTarget.setPointerCapture(event.pointerId);
        mine.live = true;
      }
      mine.moved ||= far;
      if (mine.moved) follow(mine, x, y);
    },
    onPointerUp(event: PointerEvent) {
      const mine = start.current;
      end();
      if (!mine?.live || !mine.moved) return;
      dropped.current = true;
      const target = targetAt(event.clientX, event.clientY);
      if (target) onDrop(mine.item, target);
    },
    onPointerCancel: end,
  });

  const areaProps = {
    ref: area,
    onContextMenu: (event: SyntheticEvent) => event.preventDefault(),
    onDragStart: (event: SyntheticEvent) => event.preventDefault(),
    onPointerDownCapture() {
      dropped.current = false;
    },
    onClickCapture(event: SyntheticEvent) {
      if (dropped.current) event.stopPropagation(); // the end of a drag isn't a tap
      dropped.current = false;
    },
  };

  return { drag, bind, areaProps };
}
