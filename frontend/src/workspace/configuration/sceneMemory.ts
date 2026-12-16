/**
 * The last explicitly selected scene per screen. The workspace navigation clears
 * page state between configuration tabs, so the middle selection travels through
 * this session memory the way the Equipment asset tree remembers its selection.
 */
const memoryKey = (screenId: string) => `early-warning.bindings.last-scene:${screenId}`;

export function rememberedScene(screenId: string): string | null {
  if (typeof window === 'undefined') return null;
  try { return window.sessionStorage.getItem(memoryKey(screenId)); }
  catch { return null; }
}

export function rememberScene(screenId: string, sceneKey: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (sceneKey) window.sessionStorage.setItem(memoryKey(screenId), sceneKey);
    else window.sessionStorage.removeItem(memoryKey(screenId));
  } catch { /* The selection is still preserved in the route URL. */ }
}