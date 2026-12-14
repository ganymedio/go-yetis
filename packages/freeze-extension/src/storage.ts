import { isWatch, type CheckResult, type Watch } from "./model.ts";

const WATCHES = "watches";
const RESULTS = "results";

export async function loadWatches(): Promise<Watch[]> {
  const stored = await chrome.storage.local.get(WATCHES);
  const value = stored[WATCHES];
  if (!Array.isArray(value)) return [];
  return value.filter(isWatch);
}

export async function saveWatches(watches: Watch[]): Promise<void> {
  await chrome.storage.local.set({ [WATCHES]: watches });
}

export async function loadResults(): Promise<CheckResult[]> {
  const stored = await chrome.storage.local.get(RESULTS);
  const value = stored[RESULTS];
  return Array.isArray(value) ? (value as CheckResult[]) : [];
}

export async function saveResult(next: CheckResult): Promise<CheckResult | undefined> {
  const results = await loadResults();
  const previous = results.find((result) => result.watchId === next.watchId);
  const rest = results.filter((result) => result.watchId !== next.watchId);
  await chrome.storage.local.set({ [RESULTS]: [...rest, next] });
  return previous;
}
