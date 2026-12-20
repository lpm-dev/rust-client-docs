import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { expandDevBenchmarkMarkdown } from "@/lib/benchmarks/dev-markdown";
import {
  DEFAULT_DEV_SELECTION,
  DEV_MANAGERS,
  DEV_PLATFORMS,
  DEV_WORKLOADS,
  type DevManagerId,
  type DevWorkloadId,
  devMissingReason,
  devResult,
  devSuiteInfo,
  formatDevMetric,
  isDevMeasured,
  parseDevSelection,
  withDevSelection,
} from "@/lib/benchmarks/dev-suite";
import {
  importDevCell,
  importDevSuite,
  serializeDevSuite,
} from "@/scripts/import-dev-benchmarks.mjs";

function macosTime(workload: DevWorkloadId, manager: DevManagerId) {
  const value = devResult(DEFAULT_DEV_SELECTION, workload, manager);
  if (!isDevMeasured(value)) {
    throw new Error(`${manager} has no ${workload} result`);
  }
  return formatDevMetric("time", value.time.median);
}

describe("importing a dev benchmark suite", () => {
  const sampleCell = {
    status: "ok",
    time: { n: 7, median: 58.0, min: 51.4, max: 59.7 },
    memory: { n: 7, median: 52.9, min: 50.1, max: 55.0 },
  };

  it("keeps median, fastest, and slowest samples for time and memory", () => {
    expect(importDevCell(sampleCell, 7)).toEqual([
      58, 51.4, 59.7, 52.9, 50.1, 55,
    ]);
  });

  it("distinguishes not-run cells from failed cells", () => {
    expect(importDevCell({ status: "na" }, 7)).toBe("na");
    expect(importDevCell({ status: "failed" }, 7)).toBe("failed");
  });

  it("refuses partial sample counts", () => {
    expect(() =>
      importDevCell(
        {
          ...sampleCell,
          time: { ...sampleCell.time, n: 4 },
        },
        7,
      ),
    ).toThrow(/4 of 7 samples/);
  });

  it("rejects mismatched macOS and Linux tool versions", () => {
    const base = {
      measuredAt: "2026-12-20T08:00:00.000Z",
      samples: 7,
      warmups: 2,
      pinnedRepos: {},
      host: {
        lpmCommit: "4f91ff251",
        cpu: "Apple M5 Pro",
        memoryGiB: 48,
        kernel: "27.2.0",
        filesystem: "apfs",
        versions: {
          lpm: "0.90.0",
          bun: "1.5.0",
          pnpm: "12.23.0",
          npm: "12.0.2",
          node: "24.22.1",
        },
        toolVersions: {},
      },
      workloads: Object.fromEntries(
        DEV_WORKLOADS.map((w) => [
          w.id,
          {
            results: Object.fromEntries(
              DEV_MANAGERS.map((m) => [m.id, sampleCell]),
            ),
          },
        ]),
      ),
    };
    const other = structuredClone(base);
    other.host.versions.bun = "1.4.5";
    expect(() => importDevSuite(base, other)).toThrow(/version mismatch/);
  });

  it("serializes numeric arrays on one line", () => {
    expect(serializeDevSuite({ a: { lpm: [1, 2.5, 3], npm: "na" } })).toBe(
      '{\n  "a": {\n    "lpm": [1, 2.5, 3],\n    "npm": "na"\n  }\n}\n',
    );
  });
});

describe("the imported dev suite", () => {
  it("has valid spreads or missing reasons for every platform, workload, and manager", () => {
    for (const platform of DEV_PLATFORMS) {
      for (const workload of DEV_WORKLOADS) {
        for (const manager of DEV_MANAGERS) {
          const value = devResult(
            { platform: platform.id },
            workload.id,
            manager.id,
          );
          if (isDevMeasured(value)) {
            expect(value.time.min).toBeLessThanOrEqual(value.time.median);
            expect(value.time.max).toBeGreaterThanOrEqual(value.time.median);
            expect(value.memory.min).toBeLessThanOrEqual(value.memory.median);
            expect(value.memory.max).toBeGreaterThanOrEqual(
              value.memory.median,
            );
          } else {
            expect(["na", "failed"]).toContain(value);
            expect(devMissingReason(workload.id, value)).toMatch(/\.$/);
          }
        }
      }
    }
  });

  it("measures LPM CLI in every workload on both macOS and Linux", () => {
    for (const platform of DEV_PLATFORMS) {
      for (const workload of DEV_WORKLOADS) {
        expect(
          isDevMeasured(
            devResult({ platform: platform.id }, workload.id, "lpm"),
          ),
        ).toBe(true);
      }
    }
  });
});

describe("the platform selection in the URL", () => {
  it("uses macOS as default without a query parameter", () => {
    expect(withDevSelection("", DEFAULT_DEV_SELECTION)).toBe("");
    expect(parseDevSelection("")).toEqual(DEFAULT_DEV_SELECTION);
  });

  it("round-trips Linux while preserving unrelated query parameters", () => {
    const query = withDevSelection("?utm_source=x", { platform: "linux" });
    expect(query).toBe("?utm_source=x&os=linux");
    expect(parseDevSelection(query)).toEqual({ platform: "linux" });
    expect(withDevSelection(query, DEFAULT_DEV_SELECTION)).toBe(
      "?utm_source=x",
    );
  });

  it("falls back to macOS for unknown os values", () => {
    expect(parseDevSelection("?os=windows")).toEqual(DEFAULT_DEV_SELECTION);
  });
});

describe("the Markdown copy of the dev benchmarks page", () => {
  const source = readFileSync("content/docs/dev-benchmarks.mdx", "utf8");
  const markdown = expandDevBenchmarkMarkdown(source);

  it("replaces every chart component with Markdown tables", () => {
    expect(markdown).not.toMatch(/<\/?DevBenchmark/);
    expect(markdown).toContain(
      `| LPM CLI | ${macosTime("fmt-prettier", "lpm")} | 52.9 |`,
    );
    expect(markdown).toContain(
      "| pnpm | Not run. Requires a scripts.test entry in package.json. |  |",
    );
  });

  it("appends the Linux overview under Other platforms", () => {
    expect(markdown).toContain("## Other platforms");
    expect(markdown).toContain("### Linux");
    expect(markdown.indexOf("## Other platforms")).toBeLessThan(
      markdown.indexOf("## Fixtures"),
    );
  });

  it("leaves unrelated pages untouched", () => {
    expect(expandDevBenchmarkMarkdown("## Format\n")).toBe("## Format\n");
  });
});

describe("pages that quote the dev suite", () => {
  it("lists measured versions and commit on dev-benchmarks.mdx", () => {
    const page = readFileSync("content/docs/dev-benchmarks.mdx", "utf8");
    for (const manager of DEV_MANAGERS) {
      expect(page).toMatch(
        new RegExp(
          `\\| ${manager.label} \\| ${devSuiteInfo.versions[manager.id].replaceAll(".", "\\.")}[ ,(|]`,
        ),
      );
    }
    expect(page).toContain(devSuiteInfo.lpmCommit);
  });

  it("shows matching macOS medians in comparison.mdx", () => {
    const page = readFileSync("content/docs/comparison.mdx", "utf8");
    const rows: [string, DevWorkloadId][] = [
      ["Package script: `echo hi`", "run-echo"],
      ["Node startup and tiny script", "run-node"],
      ["Local bin: `esbuild`", "exec-esbuild"],
      ["Run TSX app, warm cache", "run-tsx"],
      ["Format check: Prettier (Oxfmt)", "fmt-prettier"],
      ["Format check: Vite (Oxfmt)", "fmt-vite"],
      ["Typecheck: Hono (full)", "check-hono-full"],
      ["Lint: Effect (Oxlint)", "lint-effect"],
      ["Test runner: `node:test`", "test-node"],
    ];
    for (const [label, workload] of rows) {
      const cells = (["npm", "pnpm", "bun", "lpm"] as const).map(
        (manager) => `${macosTime(workload, manager)}ms`,
      );
      const line = page
        .split("\n")
        .find((entry) => entry.startsWith(`| ${label} |`));
      expect(line?.replaceAll("**", "")).toBe(
        `| ${label} | ${cells.join(" | ")} |`,
      );
    }
  });
});
