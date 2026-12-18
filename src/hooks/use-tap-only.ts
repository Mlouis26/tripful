import { useSyncExternalStore } from "react";

/** Touch devices and narrow screens: drag and drop is off there and tapping is the only path. */
export const TAP_ONLY_QUERY = "(pointer: coarse), (max-width: 767px)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(TAP_ONLY_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True until the browser says otherwise, so a phone never gets drag handles first. */
export function useTapOnly() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(TAP_ONLY_QUERY).matches, () => true);
}
