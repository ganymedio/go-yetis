import { watchesForHost } from "./builtin.ts";
import { checkKey, checkPin } from "./check-site.ts";
import type { CheckResult, Watch } from "./model.ts";
import { loadWatches, saveResult } from "./storage.ts";

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status !== "complete" || !tab.url) return;
  void checkTab(tabId, tab.url);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "check-tab" || typeof message.tabId !== "number" || typeof message.url !== "string") return undefined;
  void checkTab(message.tabId, message.url).then(
    (summary) => sendResponse(summary),
    (error: unknown) => sendResponse({ status: "error", summary: error instanceof Error ? error.message : "The check failed." }),
  );
  return true;
});

async function checkTab(tabId: number, rawUrl: string): Promise<CheckResult | { status: string; summary: string }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { status: "error", summary: "This tab has no address to check." };
  }
  const watches = watchesForHost(await loadWatches(), url.hostname);
  if (watches.length === 0) {
    await chrome.action.setBadgeText({ tabId, text: "" });
    return { status: "error", summary: "This tab is not a site this extension checks." };
  }
  const results = await Promise.all(watches.map((watch) => runWatch(watch, report)));
  await show(tabId, watches, results);
  const result = results.find((item) => item.watchId === watches[0]?.id) ?? results[0];
  return result ?? { status: "error", summary: "The check failed." };
}

function report(text: string): void {
  void chrome.runtime.sendMessage({ type: "check-progress", text }).catch(() => undefined);
}

async function runWatch(watch: Watch, onProgress?: (text: string) => void): Promise<CheckResult> {
  const result = watch.mode === "pin" ? await checkPin(watch) : await checkKey(watch, fetch, onProgress);
  const previous = await saveResult(result);
  if (result.status === "mismatch" && previous?.status !== "mismatch") {
    await chrome.notifications.create(`freeze-${watch.id}`, {
      type: "basic",
      iconUrl: "icons/128.png",
      title: watch.label,
      message: result.summary,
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
