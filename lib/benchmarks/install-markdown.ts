import {
  COOLDOWNS,
  DEFAULT_SELECTION,
  describeSelection,
  FIXTURES,
  formatCount,
  formatMetric,
  isMeasured,
  MANAGERS,
  METRICS,
  type Measurement,
  type MetricId,
  missingReason,
  nodeModulesEntries,
  PLATFORMS,
  type Result,
  result,
  type Selection,
  STATES,
  type StateId,
} from "./install-suite";

// The benchmarks page draws its tables in the browser from the suite data.
// Its Markdown copy has no browser, so each chart component in the page
// source becomes a plain table here, and the runs the page shows only after
// a choice in its bar are appended at the end.

function table(head: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const rule = head.map((_, column) => (column === 0 ? "---" : "---:"));
  return [line(head), line(rule), ...rows.map(line)].join("\n");
}

function missingCell(value: Result): string {
  return value === "na" ? "Not run" : "No result";
}

function stateTable(selection: Selection, state: StateId): string {
  const rows = MANAGERS.map((manager) => ({
    manager,
    value: result(selection, state, manager.id),
  }));
  const time = (value: Result) =>
    isMeasured(value) ? value.time.median : Number.POSITIVE_INFINITY;
  rows.sort((a, b) => time(a.value) - time(b.value));

  return table(
    ["Package manager", ...METRICS.map((metric) => `Median ${metric.heading}`)],
    rows.map(({ manager, value }) =>
      isMeasured(value)
        ? [
            manager.label,
            ...METRICS.map((metric) =>
              formatMetric(metric.id, value[metric.id].median),
            ),
          ]
        : [
            manager.label,
            `${missingCell(value)}. ${missingReason(selection, manager.id, value)}`,
            "",
          ],
    ),
  );
}

function overviewTable(selection: Selection, metric: MetricId): string {
  return table(
    ["Package manager", ...STATES.map((state) => state.label)],
    MANAGERS.map((manager) => [
      manager.label,
      ...STATES.map((state) => {
        const value = result(selection, state.id, manager.id);
        return isMeasured(value)
          ? formatMetric(metric, value[metric].median)
          : missingCell(value);
      }),
    ]),
  );
}

function cooldownTable(selection: Selection): string {
  const cell = (value: Measurement) =>
    `${formatMetric("time", value.time.median)} ms / ${formatMetric("memory", value.memory.median)} MiB`;
  return table(
    ["Package manager", ...COOLDOWNS.map((cooldown) => cooldown.label)],
    MANAGERS.map((manager) => [
      manager.label,
      ...COOLDOWNS.map((cooldown) => {
        const value = result(
          { ...selection, cooldown: cooldown.id },
          "first-install",
          manager.id,
        );
        return isMeasured(value) ? cell(value) : missingCell(value);
      }),
    ]),
  );
}

function entriesTable(selection: Selection): string {
  const rows = MANAGERS.flatMap((manager) => {
    const entries = nodeModulesEntries(selection, manager.id);
    return entries === undefined ? [] : [{ manager, entries }];
  }).sort((a, b) => a.entries - b.entries);
  return table(
    ["Package manager", "Entries in node_modules"],
    rows.map(({ manager, entries }) => [manager.label, formatCount(entries)]),
  );
}

function overview(selection: Selection): string {
  return [
    "Median wall time (ms):",
    overviewTable(selection, "time"),
    "Median peak memory (MiB):",
    overviewTable(selection, "memory"),
  ].join("\n\n");
}

function otherRuns(): string {
  const sections = PLATFORMS.flatMap((platform) =>
    FIXTURES.map((fixture) => ({
      ...DEFAULT_SELECTION,
      platform: platform.id,
      fixture: fixture.id,
    })),
  )
    .filter(
      (selection) =>
        selection.platform !== DEFAULT_SELECTION.platform ||
        selection.fixture !== DEFAULT_SELECTION.fixture,
    )
    .map((selection) =>
      [
        `### ${describeSelection(selection)}`,
        overview(selection),
        "First install by release cooldown (median wall time / peak memory):",
        cooldownTable(selection),
      ].join("\n\n"),
    );

  return [
    "## Other projects and platforms",
    "Product defaults for each of the other projects and platforms, and the first install under each release cooldown.",
    ...sections,
  ].join("\n\n");
}

const SHOWN = describeSelection(DEFAULT_SELECTION);

/**
 * Replaces the chart components in the processed Markdown of the benchmarks
 * page with tables. Markdown without those components comes back unchanged.
 */
export function expandBenchmarkMarkdown(markdown: string): string {
  if (!markdown.includes("<BenchmarkExplorer>")) return markdown;

  const expanded = markdown
    .replace(/^<BenchmarkExplorer>\n/m, "")
    .replace(/^<\/BenchmarkExplorer>\n/m, `${otherRuns()}\n`)
    .replace(/^<BenchmarkControls \/>\n\n/m, "")
    .replace(
      /^<BenchmarkSelection \/>$/m,
      `The tables in the sections below show the ${SHOWN}. The other projects, Linux, and the cooldowns follow in [Other projects and platforms](#other-projects-and-platforms).`,
    )
    .replace(/^<BenchmarkOverview \/>$/m, () => overview(DEFAULT_SELECTION))
    .replace(/^<BenchmarkState state="([\w-]+)" \/>$/gm, (_, state: string) =>
      stateTable(DEFAULT_SELECTION, state as StateId),
    )
    .replace(
      /^<BenchmarkCooldown \/>$/m,
      () =>
        `Median wall time / peak memory of a first install:\n\n${cooldownTable(DEFAULT_SELECTION)}`,
    )
    .replace(/^<BenchmarkEntries \/>$/m, () => entriesTable(DEFAULT_SELECTION));

  if (/<\/?Benchmark/.test(expanded)) {
    throw new Error(
      "The benchmarks page has a chart component with no Markdown form.",
    );
  }
  return expanded;
}
