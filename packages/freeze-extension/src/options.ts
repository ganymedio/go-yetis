import { parsePin } from "../../freeze/src/pin.ts";
import { pageHostFromInput, portalHostFromName, type KeyWatch, type PinWatch, type Watch } from "./model.ts";
import { loadWatches, saveWatches } from "./storage.ts";

const pinForm = document.querySelector("#pin-form");
const keyForm = document.querySelector("#key-form");
const pinFile = document.querySelector("#pin-file");
const pinLabel = document.querySelector("#pin-label");
const pinHost = document.querySelector("#pin-host");
const keyLabel = document.querySelector("#key-label");
const keyHost = document.querySelector("#key-host");
const keyPublic = document.querySelector("#key-public");
const message = document.querySelector("#message");
const watches = document.querySelector("#watches");

if (
  !(pinForm instanceof HTMLFormElement) ||
  !(keyForm instanceof HTMLFormElement) ||
  !(pinFile instanceof HTMLInputElement) ||
  !(pinLabel instanceof HTMLInputElement) ||
  !(pinHost instanceof HTMLInputElement) ||
  !(keyLabel instanceof HTMLInputElement) ||
  !(keyHost instanceof HTMLInputElement) ||
  !(keyPublic instanceof HTMLTextAreaElement) ||
  !(message instanceof HTMLElement) ||
  !(watches instanceof HTMLElement)
) {
  throw new Error("Options page is missing its controls");
}

pinFile.addEventListener("change", () => {
  const file = pinFile.files?.[0];
  if (!file) return;
  void file.text().then((text) => {
    try {
      const pin = parsePin(text, file.name);
      if (!pinLabel.value) pinLabel.value = pin.name ?? file.name;
      if (!pinHost.value && pin.name) pinHost.value = portalHostFromName(pin.name);
    } catch {
      return;
    }
  });
});

pinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void savePin();
});

keyForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void saveKey();
});

void render();

async function savePin(): Promise<void> {
  const file = pinFile.files?.[0];
  if (!file) return say("Choose a pin file.");
  try {
    const pin = parsePin(await file.text(), file.name);
    const pageHost = pageHostFromInput(pinHost.value);
    const watch: PinWatch = {
      id: crypto.randomUUID(),
      mode: "pin",
      label: pinLabel.value.trim() || pin.name || pageHost,
      pageHost,
      pin,
    };
    await addWatch(watch);
    pinForm.reset();
    say(`Saved the pin for ${pageHost}.`);
  } catch (error) {
    say(error instanceof Error ? error.message : "Could not read that pin.");
  }
}

async function saveKey(): Promise<void> {
  try {
    const pageHost = pageHostFromInput(keyHost.value);
    const publicKey = keyPublic.value.trim().toLowerCase().replace(/\s+/g, "");
    if (!/^[0-9a-f]{64}$/.test(publicKey)) throw new Error("The public key is 64 hex characters.");
    const granted = await chrome.permissions.request({ origins: [`https://${pageHost}/*`] });
    if (!granted) return say(`Allow this extension to read https://${pageHost} so it can fetch release.json.`);
    const watch: KeyWatch = {
      id: crypto.randomUUID(),
      mode: "key",
      label: keyLabel.value.trim() || pageHost,
      pageHost,
      publicKey,
    };
    await addWatch(watch);
    keyForm.reset();
    say(`Saved the publisher key for ${pageHost}.`);
  } catch (error) {
    say(error instanceof Error ? error.message : "Could not save that key.");
  }
}

async function addWatch(watch: Watch): Promise<void> {
  const current = await loadWatches();
  const rest = current.filter((item) => item.pageHost !== watch.pageHost || item.mode !== watch.mode);
  await saveWatches([...rest, watch]);
  await render();
}

async function render(): Promise<void> {
  const current = await loadWatches();
  watches.replaceChildren();
  if (current.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No watches saved.";
    watches.append(empty);
    return;
  }
  for (const watch of current) {
    const block = document.createElement("section");
    block.className = "watch";
    const title = document.createElement("h3");
    title.textContent = watch.label;
    const detail = document.createElement("p");
    detail.textContent =
      watch.mode === "pin"
        ? `${watch.pageHost} · pin · ${watch.pin.resources.length} files`
        : `${watch.pageHost} · publisher key ${watch.publicKey.slice(0, 8)}…`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      void loadWatches().then((items) => saveWatches(items.filter((item) => item.id !== watch.id)).then(render));
    });
    block.append(title, detail, remove);
    watches.append(block);
  }
}

function say(text: string): void {
  message.textContent = text;
}
