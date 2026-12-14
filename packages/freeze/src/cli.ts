#!/usr/bin/env tsx
import { writeFile } from "node:fs/promises";

// pnpm --filter runs this script with its cwd set to packages/freeze.
// Paths on the command line were typed in the shell's directory.
if (process.env.INIT_CWD) process.chdir(process.env.INIT_CWD);
import {
  compareAuthority,
  compareCode,
  compareLocal,
  compareReplacement,
  compareToPin,
  describeChanges,
  type CheckProblem,
} from "./check.ts";
import { localHashes } from "./local.ts";
import { readPin } from "./pin-file.ts";
import { buildPin, serializePin, type FreezePin } from "./pin.ts";
import { isTextPath, scanFiles, withExpectedIds } from "./scan.ts";
import {
  aggregatorFor,
  endpointsFor,
  loadName,
  loadSite,
  networkFromArgs,
  walrusId,
  type ChainResource,
  type NameLink,
  type SuiNetworkName,
} from "./site.ts";
import { writeSignedRelease } from "./release.ts";
import { readSiteTarget } from "./site-target.ts";
import { fetchWalrusBytes } from "./walrus.ts";
import { compareWalrus } from "./walrus-check.ts";

const FLAGS = new Set([
  "--network",
  "--dir",
  "--interval",
  "--out",
  "--name",
  "--pin",
  "--package",
  "--registry",
  "--treasury",
  "--graphql",
  "--aggregator",
  "--key",
  "--public",
]);

function usage(): never {
  console.error(`Usage:
  freeze sign <directory> --key <release-key.hex> --public <release-public.txt>
  freeze resources <object-id | ws-resources.json> [--network testnet|mainnet]
  freeze pin <object-id | ws-resources.json> --out freeze-pin.json [--name goyetis.sui] [--package 0x] [--registry 0x] [--treasury 0x] [--network mainnet]
  freeze verify --pin freeze-pin.json [--dir web/out]
  freeze watch --pin freeze-pin.json [--interval 15]
  freeze verify <object-id | ws-resources.json> [--dir web/out] [--network testnet|mainnet]
  freeze watch <object-id | ws-resources.json> [--dir web/out] [--interval 15] [--network testnet|mainnet]

The pin is the copy you keep. verify and watch read Sui and Walrus directly and compare the live site with that file.
--graphql and --aggregator choose the endpoints. They default to the public ones for the pin's network.`);
  process.exit(1);
}

function parseArgs(argv: string[]): { command: string; target?: string; flags: Map<string, string> } {
  const positionals: string[] = [];
  const flags = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg) continue;
    if (arg.startsWith("--")) {
      if (!FLAGS.has(arg)) usage();
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) usage();
      flags.set(arg, value);
      index += 1;
      continue;
    }
    positionals.push(arg);
  }
  const command = positionals[0];
  if (!command || !["resources", "pin", "verify", "watch", "sign"].includes(command)) usage();
  if (positionals.length > 2) usage();
  return { command, target: positionals[1], flags };
}

function stamp(): string {
  return new Date().toISOString().slice(11, 19);
}

function printProblems(problems: CheckProblem[]): void {
  for (const problem of problems) console.error(`${problem.path}: ${problem.problem}`);
}

function printReview(pin: FreezePin): void {
  const location = pin.code.readsLocation
    ? "The published code reads device location."
    : "The published code does not read device location.";
  console.log(location);
  if (pin.code.hosts.length === 0) console.log("It calls no outbound hosts.");
  else {
    console.log("Outbound hosts:");
    for (const host of pin.code.hosts) console.log(`  ${host}`);
  }
  if (pin.code.packageId) console.log(`Package ${pin.code.packageId}`);
  if (pin.code.registryId) console.log(`Registry ${pin.code.registryId}`);
  if (pin.code.treasury) console.log(`Treasury ${pin.code.treasury}`);
}

async function downloaded(
  resources: ChainResource[],
  aggregator: string,
): Promise<Map<string, Uint8Array | null>> {
  const entries = await Promise.all(
    resources.map(async (resource) => {
      const id = walrusId(resource);
      return [resource.path, await fetchWalrusBytes(aggregator, id, fetch, resource.quiltPatchId !== null)] as const;
    }),
  );
  return new Map(entries);
}

async function byteProblems(resources: ChainResource[], bytes: ReadonlyMap<string, Uint8Array | null>): Promise<CheckProblem[]> {
  return resources.flatMap((resource) => {
    const problem = compareWalrus(resource, bytes.get(resource.path) ?? null);
    return problem ? [problem] : [];
  });
}

function scanned(resources: ChainResource[], bytes: ReadonlyMap<string, Uint8Array | null>) {
  const files = resources.flatMap((resource) => {
    const file = bytes.get(resource.path);
    return file ? [{ path: resource.path, bytes: file }] : [];
  });
  return scanFiles(files);
}

interface LiveSite {
  owner: string;
  resources: ChainResource[];
  name: NameLink | null;
}

async function readLive(objectId: string, network: SuiNetworkName, name: string | null, graphql: string): Promise<LiveSite> {
  const site = await loadSite(objectId, graphql);
  const linked = name ? await loadName(name, graphql) : null;
  return { owner: site.owner, resources: site.resources, name: linked };
}

function authorityLine(pin: FreezePin, live: LiveSite): string {
  const owner = `Site owner ${live.owner}.`;
  if (!pin.name) return owner;
  if (live.name?.walrusSiteId === pin.objectId) return `${pin.name} points at this site. ${owner} Name owner ${live.name.nameOwner}.`;
  return owner;
}

async function review(
  pin: FreezePin | null,
  live: LiveSite,
  directory: string | undefined,
  aggregator: string,
  graphql: string,
): Promise<CheckProblem[]> {
  const problems: CheckProblem[] = [];
  if (pin) problems.push(...compareAuthority(live.name, live.owner, pin), ...compareToPin(live.resources, pin));
  const bytes = await downloaded(live.resources, aggregator);
  problems.push(...(await byteProblems(live.resources, bytes)));
  const complete = live.resources.every((resource) => bytes.get(resource.path));
  if (pin && complete) problems.push(...compareCode(scanned(live.resources, bytes), pin.code));
  const pointed = live.name?.walrusSiteId;
  if (pin?.name && pointed && pointed !== pin.objectId) {
    const other = await loadSite(pointed, graphql);
    const text = other.resources.filter((resource) => isTextPath(resource.path)).slice(0, 40);
    const otherBytes = await downloaded(text, aggregator);
    problems.push(...compareReplacement(scanned(text, otherBytes), pin.code, pin.name));
  }
  if (directory) problems.push(...(await compareLocal(live.resources, await localHashes(directory))));
  return problems;
}

const { command, target, flags } = parseArgs(process.argv.slice(2));
if (command === "sign") {
  const keyFile = flags.get("--key");
  const publicFile = flags.get("--public");
  if (!target || !keyFile || !publicFile) usage();
  const release = await writeSignedRelease(target, keyFile, publicFile);
  console.log(`Signed ${release.files.length} files into ${target}/release.json`);
  process.exit(0);
}

const directory = flags.get("--dir");
const pinPath = flags.get("--pin");
const interval = Number(flags.get("--interval") ?? 15);
if (command === "watch" && (!Number.isFinite(interval) || interval < 5)) usage();
if (command === "pin" && !flags.get("--out")) usage();
if ((command === "pin" || command === "resources") && !target) usage();
if ((command === "verify" || command === "watch") && !target && !pinPath) usage();

const savedPin = pinPath ? await readPin(pinPath) : null;
if (savedPin && flags.get("--network") && flags.get("--network") !== savedPin.network) {
  throw new Error(`The pin is for ${savedPin.network}. Leave --network off or pass ${savedPin.network}.`);
}

const network = savedPin?.network ?? networkFromArgs(flags.get("--network"));
const endpoints = endpointsFor(network, flags.get("--graphql"), flags.get("--aggregator"));
const objectId = savedPin?.objectId ?? (target ? await readSiteTarget(target) : "");
if (!objectId) usage();
if (target && savedPin) {
  const requested = await readSiteTarget(target);
  if (requested !== savedPin.objectId) throw new Error(`That target is ${requested}. The pin is for ${savedPin.objectId}.`);
}

if (command === "pin") {
  const name = flags.get("--name") ?? null;
  const live = await readLive(objectId, network, name, endpoints.graphql);
  if (name && !live.name) throw new Error(`${name} is not a registered SuiNS name on ${network}`);
  if (live.name?.walrusSiteId && live.name.walrusSiteId !== objectId) {
    throw new Error(`${live.name.name} points at ${live.name.walrusSiteId}, not ${objectId}`);
  }
  const bytes = await downloaded(live.resources, endpoints.aggregator);
  const missing = live.resources.filter((resource) => !bytes.get(resource.path));
  if (missing.length > 0) {
    throw new Error(`Walrus has no bytes for ${missing.map((resource) => resource.path).join(", ")}`);
  }
  const code = withExpectedIds(scanned(live.resources, bytes), {
    packageId: flags.get("--package"),
    registryId: flags.get("--registry"),
    treasury: flags.get("--treasury"),
  });
  const pin = buildPin({
    network,
    objectId,
    owner: live.owner,
    name: live.name,
    resources: live.resources,
    code,
  });
  const out = flags.get("--out") ?? "freeze-pin.json";
  await writeFile(out, serializePin(pin));
  console.log(`Wrote ${out}`);
  console.log(authorityLine(pin, live));
  if (pin.name && !pin.walrusSiteId) {
    console.log(`${pin.name} is not linked to this site yet. wal.app will not serve it until the name points at ${pin.objectId}.`);
  }
  printReview(pin);
  console.log("Read the host list, then keep this file. A later verify compares the live site with this copy.");
  process.exit(0);
}

let previous: ChainResource[] | null = null;
let previousOwner: string | null = null;
let previousName: NameLink | null = null;
let clean = true;
const watchedName = savedPin?.name ?? flags.get("--name") ?? null;

for (;;) {
  const live = await readLive(objectId, network, watchedName, endpoints.graphql);
  if (command === "resources" || previous === null) {
    for (const resource of live.resources) {
      console.log(`${resource.path}  ${walrusId(resource)}  ${resource.contentHash}`);
    }
  }
  if (command === "resources") break;

  const chainChanges = previous ? describeChanges(previous, live.resources) : [];
  const ownerChanged = previousOwner !== null && previousOwner !== live.owner;
  const nameChanged =
    previousName !== null &&
    (previousName.walrusSiteId !== live.name?.walrusSiteId ||
      previousName.nameOwner !== live.name?.nameOwner ||
      previousName.expirationMs !== live.name?.expirationMs);
  const changed = chainChanges.length > 0 || ownerChanged || nameChanged;
  if (previous && !changed) {
    console.log(`${stamp()} ${clean ? "unchanged" : "still does not match the pin"} (${live.resources.length} files)`);
  } else {
    if (previous && ownerChanged) console.error(`${stamp()} site owner changed from ${previousOwner} to ${live.owner}`);
    if (previous && nameChanged) {
      console.error(
        `${stamp()} ${watchedName ?? "name"} now points at ${live.name?.walrusSiteId ?? "nothing"}, owned by ${live.name?.nameOwner ?? "unknown"}`,
      );
    }
    for (const change of chainChanges) console.error(`${stamp()} ${change}`);
    const problems = await review(savedPin, live, directory, endpoints.aggregator, endpoints.graphql);
    clean = problems.length === 0;
    if (clean) {
      const local = directory ? " and the local build" : "";
      const pinned = savedPin ? "the pin" : "the site object";
      console.log(`Matches ${pinned}${local} (${live.resources.length} files).`);
      if (savedPin) {
        console.log(authorityLine(savedPin, live));
        printReview(savedPin);
      }
    } else {
      printProblems(problems);
    }
  }

  previous = live.resources;
  previousOwner = live.owner;
  previousName = live.name;
  if (command === "verify") break;
  await new Promise((resolve) => setTimeout(resolve, interval * 1000));
}

if (!clean) process.exit(1);
