import type { CheckResult, Watch } from "./model.ts";
import { loadResults, loadWatches } from "./storage.ts";

const list = document.querySelector("#list");
const recheck = document.querySelector("#recheck");
const options = document.querySelector("#options");

if (!(list instanceof HTMLElement) || !(recheck instanceof HTMLButtonElement) || !(options instanceof HTMLButtonElement)) {
  throw new Error("Popup is missing its controls");
}

options.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

recheck.addEventListener("click", () => {
  void chrome.runtime.sendMessage({ type: "check-active-tab" }).then(() => render());
});

void render();

async function render(): Promise<void> {
  const [watches, results] = await Promise.all([loadWatches(), loadResults()]);
  list.replaceChildren();
  if (watches.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No watches yet. Open Watches and add a pin file or a publisher public key.";
    list.append(empty);
    return;
  }
  for (const watch of watches) {
    list.append(renderWatch(watch, results.find((result) => result.watchId === watch.id)));
  }
}

function renderWatch(watch: Watch, result: CheckResult | undefined): HTMLElement {
  const block = document.createElement("section");
  block.className = "watch";
  const title = document.createElement("h3");
  title.textContent = watch.label;
  const host = document.createElement("p");
  host.textContent = `${watch.pageHost} · ${watch.mode === "pin" ? "pin" : "publisher key"}`;
  const status = document.createElement("p");
  status.className = result?.status ?? "";
  status.textContent = result ? result.summary : "Not checked on this browser yet.";
  block.append(title, host, status);
  if (result && result.problems.length > 1) {
    const more = document.createElement("p");
    more.textContent = `${result.problems.length} differences. The first is shown above.`;
    block.append(more);
  }
  return block;
}
