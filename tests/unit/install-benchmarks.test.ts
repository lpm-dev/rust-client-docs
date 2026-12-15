import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { expandBenchmarkMarkdown } from "@/lib/benchmarks/install-markdown";
import {
  COOLDOWNS,
  DEFAULT_SELECTION,
  FIXTURES,
  formatMetric,
  isMeasured,
  MANAGERS,
  type ManagerId,
  missingReason,
  PLATFORMS,
  parseSelection,
  result,
  type Selection,
  STATES,
  type StateId,
  suiteInfo,
  withSelection,
} from "@/lib/benchmarks/install-suite";
import { FEATURES } from "@/lib/home-content";
import {
  importCell,
  importRun,
  serialize,
} from "@/scripts/import-install-benchmarks.mjs";

const stats = (median: number, min = median, max = median) => ({
  median,
  min,
  max,
});

function time(state: StateId, manager: ManagerId) {
  const value = result(DEFAULT_SELECTION, state, manager);
  if (!isMeasured(value)) throw new Error(`${manager} has no ${state} result`);
  return formatMetric("time", value.time.median);
}

describe("importing a suite", () => {
  const measured = {
    successful_samples: 5,
    wall_ms: stats(1514, 1435, 1668),
    max_rss_bytes: stats(95797248, 91602944, 121487360),
    node_modules_entries: stats(40),
  };

  it("keeps the median, fastest and slowest sample of each metric", () => {
    expect(importCell(measured, 5)).toEqual([
      1514, 1435, 1668, 91.4, 87.4, 115.9,
    ]);
  });

  it("tells a manager that was not run from one that failed", () => {
    expect(importCell(undefined, 5)).toBe("na");
    expect(importCell({ successful_samples: 0 }, 5)).toBe("failed");
  });

  it("refuses a result with only some of its samples", () => {
    expect(() => importCell({ ...measured, successful_samples: 3 }, 5)).toThrow(
      /3 of 5 samples/,
    );
  });

  it("reads the six states the page shows and the first-install entries", () => {
    const scenarios = [
      "first-install",
      "fresh-checkout-warm-cache",
      "stale-cache-warm",
      "ci-cold-cache",
      "ci-warm-cache",
      "installed-cache-gone",
      "up-to-date",
    ];
    const run = importRun(
      { samples: 5 },
      scenarios.map((scenario) => ({
        scenario,
        managers: { lpm: measured, aube: { successful_samples: 0 } },
      })),
    );
    expect(Object.keys(run.states)).toEqual(STATES.map((state) => state.id));
    expect(run.states["ci-warm"].aube).toBe("failed");
    expect(run.states["ci-warm"].vlt).toBe("na");
    expect(run.entries).toEqual({ lpm: 40 });
  });

  it("writes each result on one line", () => {
    expect(serialize({ a: { lpm: [1, 2.5, 3], aube: "failed" } })).toBe(
      '{\n  "a": {\n    "lpm": [1, 2.5, 3],\n    "aube": "failed"\n  }\n}\n',
    );
  });
});

describe("the imported suite", () => {
  it("has every state and manager in every run", () => {
    for (const platform of PLATFORMS) {
      for (const fixture of FIXTURES) {
        for (const cooldown of COOLDOWNS) {
          const selection: Selection = {
            platform: platform.id,
            fixture: fixture.id,
            cooldown: cooldown.id,
          };
          for (const state of STATES) {
            for (const manager of MANAGERS) {
              const value = result(selection, state.id, manager.id);
              if (isMeasured(value)) {
                expect(value.time.min).toBeLessThanOrEqual(value.time.median);
                expect(value.time.max).toBeGreaterThanOrEqual(
                  value.time.median,
                );
              } else {
                expect(["na", "failed"]).toContain(value);
                expect(missingReason(selection, manager.id, value)).toMatch(
                  /\.$/,
                );
              }
            }
          }
        }
      }
    }
  });

  it("measures LPM CLI in every state of every run", () => {
    for (const platform of PLATFORMS) {
      for (const fixture of FIXTURES) {
        for (const cooldown of COOLDOWNS) {
          for (const state of STATES) {
            expect(
              isMeasured(
                result(
                  {
                    platform: platform.id,
                    fixture: fixture.id,
                    cooldown: cooldown.id,
                  },
                  state.id,
                  "lpm",
                ),
              ),
            ).toBe(true);
          }
        }
      }
    }
  });
});

describe("the selection in the address", () => {
  it("leaves the default view without a query", () => {
    expect(withSelection("", DEFAULT_SELECTION)).toBe("");
    expect(parseSelection("")).toEqual(DEFAULT_SELECTION);
  });

  it("round-trips a selection and keeps other parameters", () => {
    const selection: Selection = {
      fixture: "monorepo",
      platform: "linux",
      cooldown: "7d",
    };
    const query = withSelection("?utm_source=x", selection);
    expect(query).toBe("?utm_source=x&fixture=monorepo&os=linux&cooldown=7d");
    expect(parseSelection(query)).toEqual(selection);
    expect(withSelection(query, DEFAULT_SELECTION)).toBe("?utm_source=x");
  });

  it("ignores values it does not know", () => {
    expect(parseSelection("?fixture=vitepress&os=windows&cooldown=2d")).toEqual(
      DEFAULT_SELECTION,
    );
  });
});

describe("the Markdown copy of the benchmarks page", () => {
  const source = readFileSync("content/docs/benchmarks.mdx", "utf8");
  const markdown = expandBenchmarkMarkdown(source);

  it("turns every chart into a table", () => {
    expect(markdown).not.toMatch(/<\/?Benchmark/);
    expect(markdown).toContain(
      `| LPM CLI | ${time("first-install", "lpm")} | 91.4 |`,
    );
    expect(markdown).toContain(
      "| Aube | No result. Its default trust policy rejected next-auth@5.0.0-beta.30. |  |",
    );
  });

  it("appends the runs the page shows after a choice", () => {
    expect(markdown).toContain("## Other projects and platforms");
    expect(markdown).toContain("### Monorepo on Linux with product defaults");
    expect(markdown.indexOf("## Other projects and platforms")).toBeLessThan(
      markdown.indexOf("## Fixtures"),
    );
  });

  it("leaves other pages alone", () => {
    expect(expandBenchmarkMarkdown("## Install\n")).toBe("## Install\n");
  });
});

describe("pages that quote the suite", () => {
  it("lists the measured versions on the benchmarks page", () => {
    const page = readFileSync("content/docs/benchmarks.mdx", "utf8");
    for (const manager of MANAGERS) {
      if (manager.id === "firewall") continue;
      expect(page).toMatch(
        new RegExp(
          `\\| ${manager.label} \\| ${suiteInfo.versions[manager.id].replaceAll(".", "\\.")}[ ,|]`,
        ),
      );
    }
    expect(page).toContain(suiteInfo.lpmCommit);
  });

  it("shows the same medians in the comparison table", () => {
    const page = readFileSync("content/docs/comparison.mdx", "utf8");
    for (const state of STATES) {
      const cells = (["npm", "pnpm", "bun", "lpm"] as const).map(
        (manager) => `${time(state.id, manager)}ms`,
      );
      const row = page
        .split("\n")
        .find((line) => line.startsWith(`| ${state.label} |`));
      expect(row?.replaceAll("**", "")).toBe(
        `| ${state.label} | ${cells.join(" | ")} |`,
      );
    }
  });

  it("shows the same medians on the docs and site home pages", () => {
    const page = readFileSync("content/docs/index.mdx", "utf8");
    expect(page).toContain(
      `takes **${time("first-install", "lpm")} ms** (vs npm ${time("first-install", "npm")} ms / pnpm ${time("first-install", "pnpm")} ms / Bun ${time("first-install", "bun")} ms)`,
    );
    expect(page).toContain(`takes **${time("fresh-warm", "lpm")} ms**`);
    expect(page).toContain(`takes **${time("up-to-date", "lpm")} ms**`);

    const seconds = (manager: ManagerId) => {
      const value = result(DEFAULT_SELECTION, "first-install", manager);
      if (!isMeasured(value)) throw new Error(`${manager} has no result`);
      return `${(value.time.median / 1000).toFixed(1)}s`;
    };
    expect(FEATURES[0].body).toBe(
      `A first T3 app install lands in ${seconds("lpm")} vs npm at ${seconds("npm")}. Warm installs in ${time("fresh-warm", "lpm")}ms, up-to-date checks in ${time("up-to-date", "lpm")}ms.`,
    );
  });
});
