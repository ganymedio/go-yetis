import { checkKey, checkPin } from "./check-site.ts";
import type { CheckResult, Watch } from "./model.ts";
import { loadWatches, saveResult } from "./storage.ts";

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status !== "complete" || !tab.url) return;
  void checkTab(tabId, tab.url);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "check-active-tab") return undefined;
  void checkActiveTab().then(
    () => sendResponse({ ok: true }),
    (error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Check failed" }),
  );
  return true;
});

async function checkActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url) return;
  await checkTab(tab.id, tab.url);
}

async function checkTab(tabId: number, rawUrl: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return;
  }
  const watches = (await loadWatches()).filter((watch) => watch.pageHost === url.hostname);
  if (watches.length === 0) {
    await chrome.action.setBadgeText({ tabId, text: "" });
    return;
  }
  const results = await Promise.all(watches.map((watch) => runWatch(watch)));
  await show(tabId, watches, results);
}

async function runWatch(watch: Watch): Promise<CheckResult> {
  const result = watch.mode === "pin" ? await checkPin(watch) : await checkKey(watch);
  const previous = await saveResult(result);
  if (result.status === "mismatch" && previous?.status !== "mismatch") {
    await chrome.notifications.create(`freeze-${watch.id}`, {
      type: "basic",
      iconUrl: "icons/128.png",
      title: "freeze",
      message: `${watch.label}: ${result.summary}`,
    });
  }
  return result;
}

async function show(tabId: number, watches: Watch[], results: CheckResult[]): Promise<void> {
  const mismatch = results.some((result) => result.status === "mismatch");
  const error = results.some((result) => result.status === "error");
  await chrome.action.setBadgeText({ tabId, text: mismatch ? "!" : error ? "?" : "ok" });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: mismatch ? "#9b1c1c" : error ? "#8a5a00" : "#1f6b3a" });
  const lines = watches.map((watch) => {
    const result = results.find((item) => item.watchId === watch.id);
    return `${watch.label}: ${result?.summary ?? "Not checked."}`;
  });
  await chrome.action.setTitle({ tabId, title: lines.join("\n") });
}
