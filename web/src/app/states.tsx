"use client";

/**
 * Shared screen states: placeholders while loading, a line and an action when
 * empty, and the banner for offline and failed saves.
 */

/** Grey shapes in the layout's place. They stay hidden for 300 ms, so fast loads never flash. */
export function Placeholder({ kind, count = 6 }: { kind: "tile" | "row" | "line"; count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, n) => (
        <div key={n} className={`ph ph-${kind}`} aria-hidden />
      ))}
    </>
  );
}

/** One short line and, when there is something to do, one action. */
export function Empty({ text, action, onClick }: { text: string; action?: string; onClick?: () => void }) {
  return (
    <div className="empty">
      <p>{text}</p>
      {action && onClick && (
        <button className="button" onClick={onClick}>
          {action}
        </button>
      )}
    </div>
  );
}

/** The one banner at the top: offline (with changes waiting), or a save that failed. */
export function Banner({ offline, waiting, failed, onRetry }: { offline: boolean; waiting: number; failed: boolean; onRetry?: () => void }) {
  if (waiting > 0) {
    return (
      <p className="banner" role="status">
        {offline ? "Offline" : "Sending"} · {waiting} {waiting === 1 ? "change" : "changes"} waiting
      </p>
    );
  }
  if (offline) {
    return (
      <p className="banner" role="status">
        Can’t reach Home Hub
      </p>
    );
  }
  if (failed) {
    return (
      <p className="banner problem" role="alert">
        That didn’t save.
        {onRetry && (
          <button className="link" onClick={onRetry}>
            Try again
          </button>
        )}
      </p>
    );
  }
  return null;
}
