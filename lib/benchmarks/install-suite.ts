import suite from "./install-suite.json";

// `install-suite.json` is written by `scripts/import-install-benchmarks.mjs`.
// This module names what is in it and is the only place that reads it.

export const PLATFORMS = [
  { id: "macos", label: "macOS" },
  { id: "linux", label: "Linux" },
] as const;

/** `source` is where a reader can see the project that was installed. */
export const FIXTURES = [
  {
    id: "t3",
    label: "T3 app",
    detail: "25 direct dependencies",
    source: {
      label: "package.json",
      href: "https://github.com/lpm-dev/rust-client/blob/main/bench/audit-fixtures/t3-install/package.json",
    },
  },
  {
    id: "storybook",
    label: "Storybook + Radix",
    detail: "62 direct dependencies",
    source: null,
  },
  {
    id: "monorepo",
    label: "Monorepo",
    detail: "13 workspace packages",
    source: {
      label: "create-t3-turbo",
      href: "https://github.com/t3-oss/create-t3-turbo/tree/8f945b7bb3bfb3ca8358d48b1ff0214079bc11ee",
    },
  },
] as const;

export const COOLDOWNS = [
  { id: "default", label: "Default", detail: "product defaults" },
  { id: "1d", label: "1 day", detail: "a 1-day release cooldown" },
  { id: "3d", label: "3 days", detail: "a 3-day release cooldown" },
  { id: "7d", label: "7 days", detail: "a 7-day release cooldown" },
] as const;

/** `anchor` is the id of the state's heading on the benchmarks page. */
export const STATES = [
  { id: "first-install", label: "First install", anchor: "first-install" },
  { id: "fresh-warm", label: "Fresh / warm", anchor: "fresh--warm" },
  { id: "ci-cold", label: "CI cold", anchor: "ci-cold" },
  { id: "ci-warm", label: "CI warm", anchor: "ci-warm" },
  {
    id: "cache-gone",
    label: "Installed / cache gone",
    anchor: "installed--cache-gone",
  },
  { id: "up-to-date", label: "Up to date", anchor: "up-to-date" },
] as const;

export const MANAGERS = [
  { id: "lpm", label: "LPM CLI" },
  { id: "firewall", label: "LPM Firewall Enabled" },
  { id: "bun", label: "Bun" },
  { id: "pnpm", label: "pnpm" },
  { id: "npm", label: "npm" },
  { id: "nub", label: "Nub" },
  { id: "deno", label: "Deno" },
  { id: "vlt", label: "vlt" },
  { id: "upm", label: "UPM" },
  { id: "yarn", label: "Yarn" },
  { id: "aube", label: "Aube" },
] as const;

export const METRICS = [
  { id: "time", label: "Time", heading: "Wall time (ms)", unit: "ms" },
  { id: "memory", label: "Memory", heading: "Peak memory (MiB)", unit: "MiB" },
] as const;

export type PlatformId = (typeof PLATFORMS)[number]["id"];
export type FixtureId = (typeof FIXTURES)[number]["id"];
export type CooldownId = (typeof COOLDOWNS)[number]["id"];
export type StateId = (typeof STATES)[number]["id"];
export type ManagerId = (typeof MANAGERS)[number]["id"];
export type MetricId = (typeof METRICS)[number]["id"];

export type Selection = {
  fixture: FixtureId;
  platform: PlatformId;
  cooldown: CooldownId;
};

export const DEFAULT_SELECTION: Selection = {
  fixture: "t3",
  platform: "macos",
  cooldown: "default",
};

/** The median of the samples, with the fastest and the slowest one. */
export type Spread = { median: number; min: number; max: number };
export type Measurement = Record<MetricId, Spread>;

/**
 * `"na"`: the suite did not run the manager with this cooldown.
 * `"failed"`: no sample produced a verified install.
 */
export type Missing = "na" | "failed";
export type Result = Measurement | Missing;

type Cell = number[] | string;
type Run = {
  states: Record<string, Record<string, Cell>>;
  entries: Record<string, number>;
};

const runs = suite.runs as Record<string, Run>;

function run({ platform, fixture, cooldown }: Selection): Run {
  return runs[`${platform}/${fixture}/${cooldown}`];
}

export function result(
  selection: Selection,
  state: StateId,
  manager: ManagerId,
): Result {
  const cell = run(selection).states[state][manager];
  if (typeof cell === "string") return cell as Missing;
  const [time, timeMin, timeMax, memory, memoryMin, memoryMax] = cell;
  return {
    time: { median: time, min: timeMin, max: timeMax },
    memory: { median: memory, min: memoryMin, max: memoryMax },
  };
}

export function isMeasured(value: Result): value is Measurement {
  return typeof value !== "string";
}

/** Entries the first install left in `node_modules`, if it finished. */
export function nodeModulesEntries(
  selection: Selection,
  manager: ManagerId,
): number | undefined {
  return run(selection).entries[manager];
}

const TRUST_POLICY_REJECTIONS: Record<FixtureId, string> = {
  t3: "next-auth@5.0.0-beta.30",
  storybook: "@storybook/addon-a11y@8.6.19",
  monorepo: "expo@54.0.38",
};

const MONOREPO_FAILURES: Partial<Record<ManagerId, string>> = {
  npm: "Exited with an error before it installed anything.",
  yarn: "Found no catalog entry for prettier.",
  vlt: "Found no default catalog for prettier@catalog:.",
  upm: "Found no workspace package named @acme/prettier-config.",
  deno: "Reported success, but left @acme/prettier-config uninstalled.",
  nub: "Wrote no nub.lock, so the harness could not prepare this state.",
};

/** Why a manager has no result, in a sentence the page can print. */
export function missingReason(
  selection: Selection,
  manager: ManagerId,
  missing: Missing,
): string {
  if (missing === "na") return "Has no flag for a minimum release age.";
  if (manager === "aube") {
    return `Its default trust policy rejected ${TRUST_POLICY_REJECTIONS[selection.fixture]}.`;
  }
  return (
    (selection.fixture === "monorepo" && MONOREPO_FAILURES[manager]) ||
    "No sample produced a verified install."
  );
}

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Milliseconds as whole numbers, MiB with one decimal. */
export function formatMetric(metric: MetricId, value: number): string {
  return metric === "time" ? integer.format(value) : decimal.format(value);
}

export function formatCount(value: number): string {
  return integer.format(value);
}

export function byId<T extends { id: string }>(
  list: readonly T[],
  id: string,
): T {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(`unknown id: ${id}`);
  return found;
}

/** "T3 app on macOS with product defaults" */
export function describeSelection(selection: Selection): string {
  return `${byId(FIXTURES, selection.fixture).label} on ${byId(PLATFORMS, selection.platform).label} with ${byId(COOLDOWNS, selection.cooldown).detail}`;
}

/** Reads a selection from a query string. Unknown values keep the default. */
export function parseSelection(search: string): Selection {
  const params = new URLSearchParams(search);
  const pick = <T extends { id: string }>(
    list: readonly T[],
    key: string,
    fallback: T["id"],
  ): T["id"] =>
    list.find((item) => item.id === params.get(key))?.id ?? fallback;
  return {
    fixture: pick(FIXTURES, "fixture", DEFAULT_SELECTION.fixture),
    platform: pick(PLATFORMS, "os", DEFAULT_SELECTION.platform),
    cooldown: pick(COOLDOWNS, "cooldown", DEFAULT_SELECTION.cooldown),
  };
}

/** Writes a selection into a query string. The default view adds nothing. */
export function withSelection(search: string, selection: Selection): string {
  const params = new URLSearchParams(search);
  const put = (key: string, value: string, fallback: string) => {
    if (value === fallback) params.delete(key);
    else params.set(key, value);
  };
  put("fixture", selection.fixture, DEFAULT_SELECTION.fixture);
  put("os", selection.platform, DEFAULT_SELECTION.platform);
  put("cooldown", selection.cooldown, DEFAULT_SELECTION.cooldown);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const suiteInfo = {
  samples: suite.samples,
  lpmCommit: suite.lpmCommit,
  versions: suite.versions as Record<ManagerId, string>,
  platforms: suite.platforms as Record<
    PlatformId,
    {
      cpu: string;
      memoryGiB: number;
      kernel: string;
      filesystem: string;
      node: string;
    }
  >,
};
