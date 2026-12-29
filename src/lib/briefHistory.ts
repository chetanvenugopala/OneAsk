import type { RefinedBrief } from "@/lib/refineApi"

export const BRIEF_HISTORY_KEY = "oneask.briefHistory.v1"
const MAX_ENTRIES = 25

export type BriefHistoryEntry = {
  id: string
  name: string
  original: string
  result: RefinedBrief
  createdAt: string
}

export function loadBriefHistory(): BriefHistoryEntry[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(BRIEF_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is BriefHistoryEntry =>
        !!item &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.original === "string" &&
        !!item.result &&
        typeof item.result.refined_prompt === "string" &&
        typeof item.createdAt === "string",
    )
  } catch {
    return []
  }
}

export function saveBriefHistory(entries: BriefHistoryEntry[]): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(BRIEF_HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)))
  } catch {
    // Ignore storage quota / privacy mode errors cleanly.
  }
}

export function addBriefHistoryEntry(
  current: BriefHistoryEntry[],
  entry: Omit<BriefHistoryEntry, "id" | "createdAt">,
): BriefHistoryEntry[] {
  const next: BriefHistoryEntry[] = [
    {
      ...entry,
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
    },
    ...current,
  ].slice(0, MAX_ENTRIES)
  saveBriefHistory(next)
  return next
}

export function removeBriefHistoryEntry(current: BriefHistoryEntry[], id: string): BriefHistoryEntry[] {
  const next = current.filter((item) => item.id !== id)
  saveBriefHistory(next)
  return next
}
