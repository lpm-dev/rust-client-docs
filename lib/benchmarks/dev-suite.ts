import suite from "./dev-suite.json";

// `dev-suite.json` is written by `scripts/import-dev-benchmarks.mjs`.
// This module names what is in it and is the only place that reads it.

export const DEV_PLATFORMS = [
  { id: "macos", label: "macOS" },
  { id: "linux", label: "Linux" },
] as const;

export const DEV_MANAGERS = [
  { id: "lpm", label: "LPM CLI" },
  { id: "bun", label: "Bun" },
  { id: "pnpm", label: "pnpm" },
  { id: "npm", label: "npm" },
] as const;

export const DEV_METRICS = [
  { id: "time", label: "Time", heading: "Wall time (ms)", unit: "ms" },
  { id: "memory", label: "Memory", heading: "Peak memory (MiB)", unit: "MiB" },
] as const;

export const DEV_WORKLOADS = [
  {
    id: "fmt-prettier",
    category: "format",
    label: "Format check: Prettier",
    shortLabel: "fmt Prettier",
    anchor: "format-check-prettier",
  },
  {
    id: "fmt-vite",
    category: "format",
    label: "Format check: Vite",
    shortLabel: "fmt Vite",
    anchor: "format-check-vite",
  },
  {
    id: "check-hono-full",
    category: "check",
    label: "Typecheck: Hono (full)",
    shortLabel: "check Hono",
    anchor: "typecheck-hono-full",
  },
  {
    id: "check-hono-incremental",
    category: "check",
    label: "Typecheck: Hono (incremental)",
    shortLabel: "check Hono -i",
    anchor: "typecheck-hono-incremental",
  },
  {
    id: "lint-effect",
    category: "lint",
    label: "Lint: Effect",
    shortLabel: "lint Effect",
    anchor: "lint-effect",
  },
  {
    id: "lint-effect-type-aware",
    category: "lint",
    label: "Lint: Effect (type-aware)",
    shortLabel: "lint --type-aware",
    anchor: "lint-effect-type-aware",
  },
  {
    id: "bundle-three10x",
    category: "bundle",
    label: "Bundle: three10x",
    shortLabel: "bundle three10x",
    anchor: "bundle-three10x",
  },
  {
    id: "test-bun",
    category: "test-and-scripts",
    label: "Zero-config test: bun:test",
    shortLabel: "test (bun:test)",
    anchor: "zero-config-test-buntest",
  },
  {
    id: "test-node",
    category: "test-and-scripts",
    label: "Test runner: node:test",
    shortLabel: "test (node:test)",
    anchor: "test-runner-nodetest",
  },
  {
    id: "run-echo",
    category: "test-and-scripts",
    label: "Package script: echo hi",
    shortLabel: "script echo hi",
    anchor: "package-script-echo-hi",
  },
  {
    id: "run-node",
    category: "test-and-scripts",
    label: "Node startup and tiny script",
    shortLabel: "Node startup",
    anchor: "node-startup-and-tiny-script",
  },
  {
    id: "exec-esbuild",
    category: "test-and-scripts",
    label: "Local bin: esbuild",
    shortLabel: "bin esbuild",
    anchor: "local-bin-esbuild",
  },
  {
    id: "run-tsx",
    category: "test-and-scripts",
    label: "Run TSX app, warm cache",
    shortLabel: "run TSX (warm)",
    anchor: "run-tsx-app-warm-cache",
  },
] as const;

export type DevPlatformId = (typeof DEV_PLATFORMS)[number]["id"];
export type DevManagerId = (typeof DEV_MANAGERS)[number]["id"];
export type DevMetricId = (typeof DEV_METRICS)[number]["id"];
export type DevWorkloadId = (typeof DEV_WORKLOADS)[number]["id"];

export type DevSelection = {
  platform: DevPlatformId;
};

export const DEFAULT_DEV_SELECTION: DevSelection = {
  platform: "macos",
};

export type DevSpread = { median: number; min: number; max: number };
export type DevMeasurement = Record<DevMetricId, DevSpread>;
export type DevMissing = "na" | "failed";
export type DevResult = DevMeasurement | DevMissing;

type Cell = number[] | string;
const runs = suite.runs as Record<
  DevPlatformId,
  Record<DevWorkloadId, Record<DevManagerId, Cell>>
>;

export function devResult(
  selection: DevSelection,
  workload: DevWorkloadId,
  manager: DevManagerId,
): DevResult {
  const cell = runs[selection.platform][workload][manager];
  if (typeof cell === "string") return cell as DevMissing;
  const [time, timeMin, timeMax, memory, memoryMin, memoryMax] = cell;
  return {
    time: { median: time, min: timeMin, max: timeMax },
    memory: { median: memory, min: memoryMin, max: memoryMax },
  };
}

export function isDevMeasured(value: DevResult): value is DevMeasurement {
  return typeof value !== "string";
}

export function devMissingReason(
  workload: DevWorkloadId,
  missing: DevMissing,
): string {
  if (missing === "na" && workload === "test-bun") {
    return "Requires a scripts.test entry in package.json.";
  }
  if (missing === "na") {
    return "Not supported in this workload.";
  }
  return "No sample completed cleanly.";
}

const decimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Milliseconds and MiB with one decimal place. */
export function formatDevMetric(_metric: DevMetricId, value: number): string {
  return decimal.format(value);
}

export function devById<T extends { id: string }>(
  list: readonly T[],
  id: string,
): T {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(`unknown id: ${id}`);
  return found;
}

export function describeDevSelection(selection: DevSelection): string {
  return devById(DEV_PLATFORMS, selection.platform).label;
}

export function parseDevSelection(search: string): DevSelection {
  const params = new URLSearchParams(search);
  const platform =
    DEV_PLATFORMS.find((item) => item.id === params.get("os"))?.id ??
    DEFAULT_DEV_SELECTION.platform;
  return { platform };
}

export function withDevSelection(
  search: string,
  selection: DevSelection,
): string {
  const params = new URLSearchParams(search);
  if (selection.platform === DEFAULT_DEV_SELECTION.platform) {
    params.delete("os");
  } else {
    params.set("os", selection.platform);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const devSuiteInfo = {
  measuredFrom: suite.measuredFrom,
  measuredTo: suite.measuredTo,
  samples: suite.samples,
  warmups: suite.warmups,
  lpmCommit: suite.lpmCommit,
  versions: suite.versions as Record<DevManagerId | "node", string>,
  toolVersions: suite.toolVersions as Record<string, string>,
  pinnedRepos: suite.pinnedRepos as Record<
    string,
    { repo: string; commit: string }
  >,
  platforms: suite.platforms as Record<
    DevPlatformId,
    {
      cpu: string;
      memoryGiB: number;
      kernel: string;
      filesystem: string;
      node: string;
    }
  >,
};
