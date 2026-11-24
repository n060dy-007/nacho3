import type { StoredPrioritySession } from "./profileInterview";

export const PRIORITY_STORAGE_KEY = "nacho3-active-priority";
export const PRIORITY_EVENT = "nacho3-priority-change";

export function subscribeActivePriority(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  window.addEventListener(PRIORITY_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(PRIORITY_EVENT, cb);
  };
}

export function getActivePrioritySnapshot(): string {
  try {
    return localStorage.getItem(PRIORITY_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export const getActivePriorityServerSnapshot = (): string => "";

export function parseStoredPriority(raw: string): StoredPrioritySession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPrioritySession>;
    if (parsed && parsed.version === 1 && parsed.priority && parsed.answers) {
      return parsed as StoredPrioritySession;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActivePriority(session: StoredPrioritySession | null): void {
  try {
    if (session === null) {
      localStorage.removeItem(PRIORITY_STORAGE_KEY);
    } else {
      localStorage.setItem(PRIORITY_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
  window.dispatchEvent(new Event(PRIORITY_EVENT));
}
