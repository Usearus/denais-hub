export type LauncherApp = { id: string; name: string };

type Bridge = {
  listApps(): string;
  openApp(id: string): void;
  exitToAndroid(): void;
  // From launcher version 4 on.
  version?(): number;
  update?(): void;
  // From version 5 on, which can also open the photo picker.
  keepAwake?(on: boolean): void;
  // From version 6 on.
  haptic?(kind: string): void;
  // From version 7 on: 0 to 1 dims this window, -1 hands back to the tablet's setting.
  brightness?(level: number): void;
};

// Present only inside the tablet launcher (see home-hub/launcher).
export function getLauncher(): Bridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { HomeHubLauncher?: Bridge }).HomeHubLauncher ?? null;
}

export function listApps(): LauncherApp[] {
  const bridge = getLauncher();
  return bridge ? (JSON.parse(bridge.listApps()) as LauncherApp[]) : [];
}

// The launcher answers this address itself; it never reaches the web server.
export const appIconUrl = (id: string) => `/__launcher/icon?id=${encodeURIComponent(id)}`;
