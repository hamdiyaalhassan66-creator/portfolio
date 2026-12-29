import { useSyncExternalStore } from "react";

const KEY = "intro";
const EVENT = "intro:open";

const read = () => {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

// add ?intro to the URL to replay the loader
const replay = import.meta.env.DEV || new URLSearchParams(window.location.search).has("intro");
let open = replay ? false : read();
export const introSeen = () => open;

export function openIntro() {
  open = true;
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    /* storage blocked: the intro just plays again */
  }
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (notify: () => void) => {
  window.addEventListener(EVENT, notify);
  return () => window.removeEventListener(EVENT, notify);
};

export const useIntroOpen = () => useSyncExternalStore(subscribe, introSeen);