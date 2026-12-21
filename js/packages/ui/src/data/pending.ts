import { useSyncExternalStore } from "react";

// Page loads the person waits on (a new page or new filters), for the bar under the top bar. Background refreshes do not count.
let count = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Count a load while it runs. */
export function trackLoad<T>(load: Promise<T>): Promise<T> {
  count++;
  emit();
  return load.finally(() => {
    count--;
    emit();
  });
}

/** True while any tracked load runs. */
export const useLoading = (): boolean =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => count > 0,
  );

const SEEN_MAX = 60;
const seen = new Map<string, unknown>();

/** The last answer for a model address in this tab: shown at once when the page opens again, while a fresh one loads. */
export const lastSeen = <T>(url: string | null): T | null => (url ? ((seen.get(url) as T | undefined) ?? null) : null);

export function keepSeen(url: string, value: unknown): void {
  seen.delete(url);
  seen.set(url, value);
  if (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value!);
}
