export interface ExplainedError {
  summary: string;
  href: string | null;
  hrefLabel: string | null;
}

const TX_URL = /https:\/\/suiscan\.xyz\/([a-z]+)\/tx\/[1-9A-HJ-NP-Za-km-z]+/;

const ABORTS: Record<string, string> = {
  "0": "Sui rejected the location proof.",
  "1": "This catch was already used for a mint.",
  "2": "The location proof was the wrong size.",
  "6": "This Yeti's rarity is not one the mint accepts.",
  "7": "This Yeti's name is too long to mint.",
  "8": "The saved photo id was rejected.",
  "10": "This Yeti number is not in the collection.",
  "11": "The photo did not match the digest sent with it.",
  "12": "The photo still had camera metadata, so Sui refused it.",
};

function decode(message: string): string {
  const decoded = message.replace(/%[0-9A-Fa-f]{2}/g, (code) => {
    try {
      return decodeURIComponent(code);
    } catch {
      return code;
    }
  });
  return decoded.replace(/\s+/g, " ").trim();
}

function abortMeaning(text: string): string | null {
  const match =
    text.match(/go_yetis[\s\S]{0,160}?\b(\d{1,2})\b/i) ??
    text.match(/abort(?:\s+code)?[^0-9]{0,16}(\d{1,2})/i);
  return match ? (ABORTS[match[1]] ?? null) : null;
}

function looksTechnical(text: string): boolean {
  return /0x[0-9a-f]{8,}|::|\{|"[a-z_]+":|error converting|invalid transaction|read_mask|moveabort/i.test(text);
}

function notMinted(sentence: string): string {
  return `${sentence} The photo was not minted.`;
}

export function explainError(raw: string, context: "mint" | "proof" | "wallet" = "mint"): ExplainedError {
  const decoded = decode(raw);
  const url = decoded.match(TX_URL);
  const href = url?.[0] ?? null;
  const network = url?.[1] ?? "testnet";
  const body = (href ? decoded.replace(href, "") : decoded).replace(/\s+\./g, ".").replace(/\s{2,}/g, " ").trim();
  const lower = body.toLowerCase();
  const abort = abortMeaning(body);

  let summary: string;
  if (lower.includes("read_mask") || lower.includes("read mask")) {
    summary = notMinted("The mint never reached Sui. Reload the page and mint again.");
  } else if (lower.includes("pure argument") || lower.includes("16384") || lower.includes("size limit exceeded")) {
    summary = notMinted("The photo is too big for one Sui transaction. Take it again, then mint.");
  } else if (
    (lower.includes("insufficient") && (lower.includes("gas") || lower.includes("sui") || lower.includes("coin"))) ||
    lower.includes("no valid gas") ||
    lower.includes("missinggaspayment")
  ) {
    summary = notMinted("Slush could not pay gas from this wallet's testnet SUI.");
  } else if (lower.includes("service unavailable") || lower === "unavailable") {
    summary = notMinted("Sui testnet was unavailable for a moment. Mint again.");
  } else if (lower.includes("found null") || lower.includes("expected value to be of type number")) {
    summary = notMinted("The wallet could not read the mint transaction. Reload and mint again.");
  } else if (lower.includes("unsupported enum") || lower.includes("validduring")) {
    summary = notMinted("This wallet cannot pay gas from a testnet address balance. Update Slush and mint again.");
  } else if (/user rejected|rejected the request|rejected by (the )?user/.test(lower)) {
    summary = notMinted("The wallet did not sign the mint.");
  } else if (lower.includes("failed to fetch") || lower.includes("could not reach")) {
    summary = notMinted("Could not reach Sui testnet. Check the connection and mint again.");
  } else if (abort) {
    summary = href ? `${abort} Sui recorded the failed mint.` : notMinted(abort);
  } else if (body.toLowerCase().startsWith("the transaction failed on sui")) {
    const reason = body.replace(/^The transaction failed on Sui \w+:\s*/i, "").replace(/\.$/, "");
    summary = looksTechnical(reason) || reason.length === 0
      ? "Sui recorded the transaction, and the mint failed."
      : notMinted(reason.endsWith(".") ? reason.slice(0, -1) : reason);
  } else if (href) {
    summary = "Sui recorded the transaction, and the mint failed.";
  } else if (looksTechnical(body)) {
    summary = context === "proof"
      ? "The location proof could not be prepared. Try again."
      : context === "wallet"
        ? "The wallet could not connect. Try again."
        : notMinted("Something went wrong while minting. Try again.");
  } else {
    summary = body;
  }

  return {
    summary,
    href,
    hrefLabel: href ? `View the transaction on ${network}` : null,
  };
}
