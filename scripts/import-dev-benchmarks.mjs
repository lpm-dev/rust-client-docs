#!/usr/bin/env node

// Turns a macOS + Linux dev benchmark report pair into `lib/benchmarks/dev-suite.json`.
//
//   node scripts/import-dev-benchmarks.mjs <macos.json> <linux.json> [--lpm-version <version>]

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUTPUT_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "lib",
  "benchmarks",
  "dev-suite.json",
);

const MANAGERS = ["lpm", "bun", "pnpm", "npm"];

const WORKLOADS = [
  "fmt-prettier",
  "fmt-vite",
  "check-hono-full",
  "check-hono-incremental",
  "lint-effect",
  "lint-effect-type-aware",
  "bundle-three10x",
  "test-bun",
  "test-node",
  "run-echo",
  "run-node",
  "exec-esbuild",
  "run-tsx",
];

const round = (value, digits = 1) => Number(value.toFixed(digits));

/**
 * One manager in one workload: six numbers (wall time in ms, then peak RSS in
 * MiB, each as median, fastest, slowest), or `"na"` / `"failed"`.
 */
export function importDevCell(entry, samples) {
  if (!entry || entry.status === "na") return "na";
  if (entry.status !== "ok" || !entry.time || !entry.memory) return "failed";
  if (entry.time.n !== samples) {
    throw new Error(
      `a result has ${entry.time.n} of ${samples} samples; refusing partial data`,
    );
  }
  return [
    round(entry.time.median, 1),
    round(entry.time.min, 1),
    round(entry.time.max, 1),
    round(entry.memory.median, 1),
    round(entry.memory.min, 1),
    round(entry.memory.max, 1),
  ];
}

export function importDevPlatform(report) {
  const workloads = {};
  for (const id of WORKLOADS) {
    const entry = report.workloads?.[id];
    if (!entry) throw new Error(`report is missing workload ${id}`);
    workloads[id] = Object.fromEntries(
      MANAGERS.map((manager) => [
        manager,
        importDevCell(entry.results?.[manager], report.samples),
      ]),
    );
  }
  return workloads;
}

export function importDevSuite(macosReport, linuxReport, { lpmVersion } = {}) {
  if (macosReport.samples !== linuxReport.samples) {
    throw new Error("macOS and Linux reports used different sample counts");
  }
  if (macosReport.host.lpmCommit !== linuxReport.host.lpmCommit) {
    throw new Error("macOS and Linux reports measured different LPM commits");
  }
  const versions = { ...macosReport.host.versions };
  for (const key of Object.keys(versions)) {
    if (linuxReport.host.versions[key] !== versions[key]) {
      throw new Error(
        `version mismatch for ${key}: macOS=${versions[key]} vs Linux=${linuxReport.host.versions[key]}`,
      );
    }
  }
  if (lpmVersion) versions.lpm = lpmVersion;

  const platformInfo = (host) => ({
    cpu: host.cpu,
    memoryGiB: host.memoryGiB,
    kernel: host.kernel,
    filesystem: host.filesystem,
    node: host.versions.node,
  });

  const measured = [macosReport.measuredAt, linuxReport.measuredAt].sort();

  return {
    measuredFrom: measured[0],
    measuredTo: measured[measured.length - 1],
    lpmCommit: macosReport.host.lpmCommit,
    samples: macosReport.samples,
    warmups: macosReport.warmups,
    versions,
    toolVersions: { ...macosReport.host.toolVersions },
    pinnedRepos: macosReport.pinnedRepos,
    platforms: {
      macos: platformInfo(macosReport.host),
      linux: platformInfo(linuxReport.host),
    },
    runs: {
      macos: importDevPlatform(macosReport),
      linux: importDevPlatform(linuxReport),
    },
  };
}

/** Pretty-printed, with each array of numbers on one line. */
export function serializeDevSuite(suite) {
  return `${JSON.stringify(suite, null, 2).replace(
    /\[\n\s+([^[\]{}]+?)\n\s+\]/g,
    (_, items) => `[${items.replace(/\s*\n\s*/g, " ")}]`,
  )}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = args.indexOf("--lpm-version");
  const lpmVersion = flag >= 0 ? args.splice(flag, 2)[1] : undefined;
  const [macosFile, linuxFile] = args;
  if (!macosFile || !linuxFile) {
    console.error(
      "usage: node scripts/import-dev-benchmarks.mjs <macos.json> <linux.json> [--lpm-version <version>]",
    );
    process.exit(2);
  }
  const macosReport = JSON.parse(readFileSync(path.resolve(macosFile), "utf8"));
  const linuxReport = JSON.parse(readFileSync(path.resolve(linuxFile), "utf8"));
  const suite = importDevSuite(macosReport, linuxReport, { lpmVersion });
  writeFileSync(OUTPUT_FILE, serializeDevSuite(suite));
  console.log(
    `Imported ${WORKLOADS.length} workloads across macOS and Linux into ${path.relative(process.cwd(), OUTPUT_FILE)}`,
  );
}
