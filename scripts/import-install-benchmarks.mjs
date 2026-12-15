#!/usr/bin/env node

// Turns one install benchmark suite into the data file the benchmarks page
// reads. A suite holds one run per platform, fixture and cooldown, each with
// the `plan.json` and `summary.json` the harness wrote.
//
//   node scripts/import-install-benchmarks.mjs <suite-directory> [--lpm-version <version>]
//
// A suite measures a build of LPM CLI from before its release, which still
// reports the previous version. `--lpm-version` names the release that ships
// the measured commit.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUTPUT_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "lib",
  "benchmarks",
  "install-suite.json",
);

const PLATFORMS = { macos: "macos-arm64", linux: "linux-arm64-ext4" };
const FIXTURES = {
  t3: "t3-install",
  storybook: "peer-heavy-storybook",
  monorepo: "create-t3-turbo",
};
const COOLDOWNS = {
  default: "default",
  "1d": "mra-1d",
  "3d": "mra-3d",
  "7d": "mra-7d",
};
const STATES = {
  "first-install": "first-install",
  "fresh-warm": "fresh-checkout-warm-cache",
  "ci-cold": "ci-cold-cache",
  "ci-warm": "ci-warm-cache",
  "cache-gone": "installed-cache-gone",
  "up-to-date": "up-to-date",
};
const MANAGERS = {
  lpm: "lpm",
  firewall: "lpm-monitor",
  bun: "bun",
  pnpm: "pnpm",
  npm: "npm",
  nub: "nub",
  deno: "deno",
  vlt: "vlt",
  upm: "upm",
  yarn: "yarn",
  aube: "aube",
};

const MIB = 1024 * 1024;

const round = (value, digits) => Number(value.toFixed(digits));

/** `[median, fastest, slowest]`, in the unit the page prints. */
function spread(stats, scale, digits) {
  return [stats.median, stats.min, stats.max].map((value) =>
    round(value / scale, digits),
  );
}

/**
 * One manager in one state: six numbers (wall time in ms, then peak RSS in
 * MiB, each as median, fastest, slowest), or the reason it has none.
 * `"na"` means the suite did not run the manager with this cooldown, and
 * `"failed"` that no sample produced a verified install.
 */
export function importCell(result, samples) {
  if (!result) return "na";
  if (!result.successful_samples) return "failed";
  if (result.successful_samples !== samples) {
    throw new Error(
      `a result has ${result.successful_samples} of ${samples} samples; the page has no way to say that yet`,
    );
  }
  return [
    ...spread(result.wall_ms, 1, 1),
    ...spread(result.max_rss_bytes, MIB, 1),
  ];
}

export function importRun(plan, summary) {
  const byScenario = new Map(summary.map((entry) => [entry.scenario, entry]));
  /** @type {Record<string, Record<string, number[] | string>>} */
  const states = {};
  for (const [state, scenario] of Object.entries(STATES)) {
    const managers = byScenario.get(scenario)?.managers;
    if (!managers) throw new Error(`the run has no ${scenario} results`);
    states[state] = Object.fromEntries(
      Object.entries(MANAGERS).map(([manager, id]) => [
        manager,
        importCell(managers[id], plan.samples),
      ]),
    );
  }

  const first = byScenario.get(STATES["first-install"]).managers;
  /** @type {Record<string, number>} */
  const entries = {};
  for (const [manager, id] of Object.entries(MANAGERS)) {
    const count = first[id]?.node_modules_entries?.median;
    if (Number.isFinite(count)) entries[manager] = Math.round(count);
  }
  return { states, entries };
}

function version(info) {
  const [line] = info.version.split("\n");
  return line.match(/\d+\.\d+\.\d+(?:-[\w.]+)?/)?.[0] ?? line;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function importSuite(suiteDir, { lpmVersion } = {}) {
  const runs = {};
  const platforms = {};
  const created = [];
  let samples;
  let versions;

  for (const [platform, platformDir] of Object.entries(PLATFORMS)) {
    for (const [fixture, fixtureDir] of Object.entries(FIXTURES)) {
      for (const [cooldown, cooldownDir] of Object.entries(COOLDOWNS)) {
        const dir = path.join(
          suiteDir,
          "runs",
          platformDir,
          `${fixtureDir}-${cooldownDir}`,
        );
        const plan = readJson(path.join(dir, "plan.json"));
        const summary = readJson(path.join(dir, "summary.json"));

        samples ??= plan.samples;
        if (plan.samples !== samples) {
          throw new Error(`${dir} has ${plan.samples} samples, not ${samples}`);
        }
        created.push(plan.created_at);
        runs[`${platform}/${fixture}/${cooldown}`] = importRun(plan, summary);

        if (cooldown !== "default") continue;
        const runVersions = Object.fromEntries(
          Object.entries(MANAGERS).map(([manager, id]) => [
            manager,
            version(plan.manager_info[id]),
          ]),
        );
        versions ??= runVersions;
        if (JSON.stringify(runVersions) !== JSON.stringify(versions)) {
          throw new Error(`${dir} measured other versions than the first run`);
        }
        platforms[platform] = {
          cpu: plan.cpu,
          memoryGiB: round(plan.total_memory_bytes / 1024 ** 3, 1),
          kernel: plan.os_release,
          filesystem: plan.work_filesystem,
          node: plan.node,
        };
      }
    }
  }

  if (lpmVersion) {
    versions.lpm = lpmVersion;
    versions.firewall = lpmVersion;
  }

  created.sort();
  return {
    suite: path.basename(suiteDir),
    measuredFrom: created[0],
    measuredTo: created.at(-1),
    lpmCommit: readFileSync(path.join(suiteDir, "repo-commit.txt"), "utf8")
      .trim()
      .split(/\s+/)[0],
    samples,
    versions,
    platforms,
    runs,
  };
}

/** Pretty-printed, with each array of numbers on one line. */
export function serialize(suite) {
  return `${JSON.stringify(suite, null, 2).replace(
    /\[\n\s+([^[\]{}]+?)\n\s+\]/g,
    (_, items) => `[${items.replace(/\s*\n\s*/g, " ")}]`,
  )}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = args.indexOf("--lpm-version");
  const lpmVersion = flag >= 0 ? args.splice(flag, 2)[1] : undefined;
  const [suiteDir] = args;
  if (!suiteDir || (flag >= 0 && !/^\d+\.\d+\.\d+$/.test(lpmVersion ?? ""))) {
    console.error(
      "usage: node scripts/import-install-benchmarks.mjs <suite-directory> [--lpm-version <version>]",
    );
    process.exit(2);
  }
  const suite = importSuite(path.resolve(suiteDir), { lpmVersion });
  writeFileSync(OUTPUT_FILE, serialize(suite));
  console.log(
    `${Object.keys(suite.runs).length} runs from ${suite.suite} written to ${path.relative(process.cwd(), OUTPUT_FILE)}`,
  );
}
