import {
  DEFAULT_DEV_SELECTION,
  DEV_MANAGERS,
  DEV_METRICS,
  DEV_PLATFORMS,
  DEV_WORKLOADS,
  type DevMetricId,
  type DevResult,
  type DevSelection,
  type DevWorkloadId,
  describeDevSelection,
  devMissingReason,
  devResult,
  formatDevMetric,
  isDevMeasured,
} from "./dev-suite";

function table(head: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const rule = head.map((_, column) => (column === 0 ? "---" : "---:"));
  return [line(head), line(rule), ...rows.map(line)].join("\n");
}

function missingCell(value: DevResult): string {
  return value === "na" ? "Not run" : "No result";
}

function workloadTable(
  selection: DevSelection,
  workload: DevWorkloadId,
): string {
  const rows = DEV_MANAGERS.map((manager) => ({
    manager,
    value: devResult(selection, workload, manager.id),
  }));
  const time = (value: DevResult) =>
    isDevMeasured(value) ? value.time.median : Number.POSITIVE_INFINITY;
  rows.sort((a, b) => time(a.value) - time(b.value));

  return table(
    [
      "Package manager",
      ...DEV_METRICS.map((metric) => `Median ${metric.heading}`),
    ],
    rows.map(({ manager, value }) =>
      isDevMeasured(value)
        ? [
            manager.label,
            ...DEV_METRICS.map((metric) =>
              formatDevMetric(metric.id, value[metric.id].median),
            ),
          ]
        : [
            manager.label,
            `${missingCell(value)}. ${devMissingReason(workload, value)}`,
            "",
          ],
    ),
  );
}

function overviewTable(selection: DevSelection, metric: DevMetricId): string {
  return table(
    ["Workload", ...DEV_MANAGERS.map((manager) => manager.label)],
    DEV_WORKLOADS.map((workload) => [
      workload.label,
      ...DEV_MANAGERS.map((manager) => {
        const value = devResult(selection, workload.id, manager.id);
        return isDevMeasured(value)
          ? formatDevMetric(metric, value[metric].median)
          : missingCell(value);
      }),
    ]),
  );
}

function overview(selection: DevSelection): string {
  return [
    "Median wall time (ms):",
    overviewTable(selection, "time"),
    "Median peak memory (MiB):",
    overviewTable(selection, "memory"),
  ].join("\n\n");
}

function otherPlatforms(): string {
  const sections = DEV_PLATFORMS.filter(
    (platform) => platform.id !== DEFAULT_DEV_SELECTION.platform,
  ).map((platform) => {
    const selection: DevSelection = { platform: platform.id };
    return [`### ${describeDevSelection(selection)}`, overview(selection)].join(
      "\n\n",
    );
  });

  return [
    "## Other platforms",
    "All thirteen dev workloads on Linux.",
    ...sections,
  ].join("\n\n");
}

const SHOWN = describeDevSelection(DEFAULT_DEV_SELECTION);

/**
 * Replaces the chart components in the processed Markdown of the dev
 * benchmarks page with plain Markdown tables.
 */
export function expandDevBenchmarkMarkdown(markdown: string): string {
  if (!markdown.includes("<DevBenchmarkExplorer>")) return markdown;

  const expanded = markdown
    .replace(/^<DevBenchmarkExplorer>\n/m, "")
    .replace(/^<\/DevBenchmarkExplorer>\n/m, `${otherPlatforms()}\n`)
    .replace(/^<DevBenchmarkControls \/>\n\n/m, "")
    .replace(
      /^<DevBenchmarkSelection \/>$/m,
      `The tables in the sections below show ${SHOWN}. Linux results follow in [Other platforms](#other-platforms).`,
    )
    .replace(/^<DevBenchmarkOverview \/>$/m, () =>
      overview(DEFAULT_DEV_SELECTION),
    )
    .replace(
      /^<DevBenchmarkWorkload workload="([\w-]+)" \/>$/gm,
      (_, workload: string) =>
        workloadTable(DEFAULT_DEV_SELECTION, workload as DevWorkloadId),
    );

  if (/<\/?DevBenchmark/.test(expanded)) {
    throw new Error(
      "The dev benchmarks page has a chart component with no Markdown form.",
    );
  }
  return expanded;
}
