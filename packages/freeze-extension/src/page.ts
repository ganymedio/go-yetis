import { GO_YETIS } from "./builtin.ts";
import type { CheckResult, ReleaseRecord } from "./model.ts";
import { loadResults } from "./storage.ts";

const status = document.querySelector("#status");
const recordNode = document.querySelector("#record");
const recheck = document.querySelector("#recheck");

if (!(status instanceof HTMLElement) || !(recordNode instanceof HTMLElement)) {
  throw new Error("Page is missing its status");
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "check-progress" && typeof message.text === "string") {
    status.className = "line";
    status.textContent = message.text;
  }
});

if (recheck instanceof HTMLButtonElement) {
  recheck.addEventListener("click", () => {
    void runCheck(recheck);
  });
}

void render();

async function runCheck(button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  status.className = "line";
  status.textContent = "Checking this tab.";
  recordNode.replaceChildren();
  recordNode.hidden = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !tab.url) {
      show({ status: "error", summary: "This tab has no address to check." });
      return;
    }
    const response: { status?: string; summary?: string; record?: ReleaseRecord; checkedAt?: string } =
      await chrome.runtime.sendMessage({
        type: "check-tab",
        tabId: tab.id,
        url: tab.url,
      });
    show(response);
  } catch (error) {
    show({ status: "error", summary: error instanceof Error ? error.message : "The check failed." });
  } finally {
    button.disabled = false;
  }
}

async function render(): Promise<void> {
  try {
    const result = (await loadResults()).find((item) => item.watchId === GO_YETIS.id);
    if (result) show(result);
  } catch {
    return;
  }
}

function show(result: Pick<CheckResult, "status" | "summary"> & { record?: ReleaseRecord; checkedAt?: string }): void {
  status.className = `line ${result.status}`;
  status.textContent = result.summary;
  recordNode.replaceChildren();
  if (!result.record) {
    recordNode.hidden = true;
    return;
  }
  recordNode.hidden = false;
  recordNode.append(
    field("Publisher key in this extension", result.record.publisherKey),
    field("Key on the signed list", result.record.releaseKey),
    field("Signature", result.record.signature),
  );
  if (result.record.siteObjectId && result.record.network) {
    recordNode.append(linkField("Site object", suiscanObject(result.record.network, result.record.siteObjectId), "View on Suiscan"));
  }
  if (result.record.chainNote) recordNode.append(field("Site object", result.record.chainNote));
  const label = document.createElement("p");
  label.className = "files-label";
  label.textContent = `${result.record.files.length} files`;
  const list = document.createElement("ol");
  list.className = "files";
  for (const file of result.record.files) {
    const item = document.createElement("li");
    const path = document.createElement("p");
    path.className = "path";
    path.textContent = file.path;
    const hash = document.createElement("p");
    hash.className = "hash";
    hash.textContent =
      file.computed && file.computed !== file.sha256
        ? `Signed ${file.sha256} Downloaded ${file.computed}`
        : (file.computed ?? file.sha256);
    item.append(path, hash);
    if (file.quiltPatchId) {
      const patch = document.createElement("p");
      patch.className = "hash";
      patch.textContent = file.quiltPatchId;
      item.append(patch);
    }
    const links = document.createElement("p");
    links.className = "links";
    if (file.blobId && result.record.network) {
      links.append(anchor(walruscanBlob(result.record.network, file.blobId), "Blob on Walruscan"));
    }
    if (file.quiltPatchId && result.record.network) {
      links.append(anchor(quiltPatchUrl(result.record.network, file.quiltPatchId), "This file"));
    }
    if (links.childNodes.length > 0) item.append(links);
    list.append(item);
  }
  recordNode.append(label, list);
  if (result.checkedAt) {
    const when = document.createElement("p");
    when.className = "when";
    const date = new Date(result.checkedAt);
    when.textContent = Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
    recordNode.append(when);
  }
}

function linkField(label: string, href: string, text: string): HTMLElement {
  const block = document.createElement("section");
  block.className = "field";
  const name = document.createElement("p");
  name.className = "field-label";
  name.textContent = label;
  const links = document.createElement("p");
  links.className = "links";
  links.append(anchor(href, text));
  block.append(name, links);
  return block;
}

function anchor(href: string, text: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.className = "out";
  link.href = href;
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = text;
  return link;
}

function suiscanObject(network: string, objectId: string): string {
  return `https://suiscan.xyz/${network}/object/${objectId}`;
}

function walruscanBlob(network: string, blobId: string): string {
  return `https://walruscan.com/${network}/blob/${blobId}`;
}

function quiltPatchUrl(network: string, patchId: string): string {
  const aggregator = network === "testnet"
    ? "https://aggregator.walrus-testnet.walrus.space"
    : "https://aggregator.walrus-mainnet.walrus.space";
  return `${aggregator}/v1/blobs/by-quilt-patch-id/${patchId}`;
}

function field(label: string, value: string): HTMLElement {
  const block = document.createElement("section");
  block.className = "field";
  const name = document.createElement("p");
  name.className = "field-label";
  name.textContent = label;
  const code = document.createElement("p");
  code.className = "field-value";
  code.textContent = value;
  block.append(name, code);
  return block;
}
