export const isFullscreenSupported = () => typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

export const isFullscreen = () => !!document.fullscreenElement;

export async function toggleFullscreen(): Promise<void> {
  if (!isFullscreenSupported()) return;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    // The browser may refuse (e.g. not triggered by a user gesture); ignore silently.
  }
}
