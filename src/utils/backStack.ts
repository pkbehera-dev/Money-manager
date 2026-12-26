const backHandlers: Array<() => void> = [];

/**
 * Registers a modal/sheet close callback on the LIFO back-button stack.
 * Returns an unregister function to call on close/unmount.
 */
export function pushBackHandler(handler: () => void): () => void {
  backHandlers.push(handler);
  return () => {
    const idx = backHandlers.lastIndexOf(handler);
    if (idx !== -1) {
      backHandlers.splice(idx, 1);
    }
  };
}

/**
 * Runs the topmost open modal/sheet close handler if one exists.
 * Returns true if a modal consumed the back press.
 */
export function runTopBackHandler(): boolean {
  const top = backHandlers.pop();
  if (!top) return false;
  top();
  return true;
}
