"use client";

import { useSyncExternalStore } from "react";

const everySecond = (tick: () => void) => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
};

/** The time to the second. Null while rendering on the server, so the first client render matches it. */
export const useNow = () =>
  useSyncExternalStore(
    everySecond,
    () => Math.floor(Date.now() / 1000) * 1000,
    () => null,
  );
