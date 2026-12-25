// apps/web/src/components/data-table/notice-host.ts

/**
 * The dialog a floating notice must be drawn in, or null for the page itself.
 *
 * `showModal()` lifts a dialog into the browser's top layer and makes everything outside it
 * inert: no z-index can put a page element above it or keep its buttons clickable. Screens
 * render their drawer before the confirm dialogs that open over it, so the last one is on top.
 */
export function noticeHost<T>(scope: { querySelectorAll(selector: string): ArrayLike<T> }): T | null {
  const open = scope.querySelectorAll('dialog[open]');
  return open[open.length - 1] ?? null;
}
