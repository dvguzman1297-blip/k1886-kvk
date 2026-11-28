import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Only allow same-origin relative redirects. */
export function safeNextPath(value: unknown, fallback = "/apply"): string {
  return typeof value === "string" && /^\/(?![/\\])[\w\-/?=&]*$/.test(value) ? value : fallback;
}
