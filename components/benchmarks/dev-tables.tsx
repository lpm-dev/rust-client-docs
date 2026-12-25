"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Segmented } from "@/components/benchmarks/controls";
import { useDevBenchmarks } from "@/components/benchmarks/dev-selection";
import { PackageManagerLabel } from "@/components/package-manager-label";
import {
  DEV_MANAGERS,
  DEV_METRICS,
  DEV_WORKLOADS,
  type DevManagerId,
  type DevMeasurement,
  type DevMetricId,
  type DevMissing,
  type DevSpread,
  type DevWorkloadId,
  describeDevSelection,
  devById,
  devMissingReason,
  devResult,
  devSuiteInfo,
  formatDevMetric,
  isDevMeasured,
} from "@/lib/benchmarks/dev-suite";
import { cn } from "@/lib/cn";

type DevManager = (typeof DEV_MANAGERS)[number];
type Direction = "ascending" | "descending";

const LPM_BAR: Partial<Record<DevManagerId, string>> = {
  lpm: "bg-[#2376E3] dark:bg-[#4C94F5]",
};
const OTHER_BAR = "bg-fd-foreground/20";
const BEST_CELL = "bg-[#2376E3]/8 dark:bg-[#4C94F5]/12";

const HEAD =
  "border-b px-3 py-2 text-xs font-medium text-fd-muted-foreground whitespace-nowrap";
const CELL = "border-b px-3 py-2 group-last/row:border-b-0";

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="not-prose my-6 overflow-x-auto rounded-xl border bg-fd-card">
      {children}
    </div>
  );
}

function Bar({
  spread,
  scale,
  className,
}: {
  spread: DevSpread;
  scale: number;
  className: string;
}) {
  const share = (value: number) => (scale > 0 ? (value / scale) * 100 : 0);
  const range = share(spread.max - spread.min);

  return (
    <span aria-hidden="true" className="relative block h-2.5 min-w-10 flex-1">
      <span
        className={cn("block h-full min-w-0.5 rounded-e-[3px]", className)}
        style={{ width: `${share(spread.median)}%` }}
      />
      {range >= 2 && (
        <span
          data-range=""
          className="absolute inset-y-0.5 border-x border-fd-foreground/60"
          style={{ left: `${share(spread.min)}%`, width: `${range}%` }}
        >
          <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-fd-foreground/60" />
        </span>
      )}
    </span>
  );
}

function SortHeader({
  label,
  active,
  direction,
  onSort,
}: {
  label: string;
  active: boolean;
  direction: Direction;
  onSort: (direction: Direction) => void;
}) {
  const next: Direction =
    active && direction === "ascending" ? "descending" : "ascending";
  const action = `${label}: sort ${next === "ascending" ? "lowest" : "highest"} first`;
  const Icon = !active
    ? ArrowUpDown
    : direction === "ascending"
      ? ArrowUp
      : ArrowDown;

  return (
    <th
      scope="col"
      aria-sort={active ? direction : undefined}
      className={cn(HEAD, "w-[36%] text-right")}
    >
      <button
        type="button"
        aria-label={action}
        title={action}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm transition-colors hover:text-fd-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fd-primary"
        onClick={() => onSort(next)}
      >
        {label}
        <Icon
          aria-hidden="true"
          className={cn("size-3.5 shrink-0", active && "text-fd-foreground")}
        />
      </button>
    </th>
  );
}

function lowest(values: number[]) {
  return values.length > 0 ? Math.min(...values) : Number.NaN;
}

function highest(values: number[]) {
  return values.length > 0 ? Math.max(...values) : 0;
}

/** Time and memory for one dev workload, one row per package manager. */
export function DevBenchmarkWorkload({
  workload,
}: {
  workload: DevWorkloadId;
}) {
  const { selection } = useDevBenchmarks();
  const [sort, setSort] = useState<{
    metric: DevMetricId;
    direction: Direction;
  }>({
    metric: "time",
    direction: "ascending",
  });

  const rows = DEV_MANAGERS.map((manager) => ({
    manager,
    value: devResult(selection, workload, manager.id),
  }));
  const measured = rows
    .filter((row): row is { manager: DevManager; value: DevMeasurement } =>
      isDevMeasured(row.value),
    )
    .sort(
      (a, b) =>
        (a.value[sort.metric].median - b.value[sort.metric].median) *
        (sort.direction === "ascending" ? 1 : -1),
    );
  const missing = rows.filter(
    (row): row is { manager: DevManager; value: DevMissing } =>
      !isDevMeasured(row.value),
  );
  const scale = (metric: DevMetricId) =>
    highest(measured.map((row) => row.value[metric].max));
  const best = (metric: DevMetricId) =>
    lowest(measured.map((row) => row.value[metric].median));

  return (
    <Card>
      <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-sm tabular-nums">
        <caption className="sr-only">
          {devById(DEV_WORKLOADS, workload).label}:{" "}
          {describeDevSelection(selection)}
        </caption>
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, "text-left")}>
              Package manager
            </th>
            {DEV_METRICS.map((metric) => (
              <SortHeader
                key={metric.id}
                label={metric.heading}
                active={sort.metric === metric.id}
                direction={sort.direction}
                onSort={(direction) =>
                  setSort({ metric: metric.id, direction })
                }
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {measured.map(({ manager, value }) => (
            <tr key={manager.id} className="group/row">
              <th scope="row" className={cn(CELL, "text-left font-normal")}>
                <PackageManagerLabel manager={manager.id}>
                  {manager.label}
                </PackageManagerLabel>
              </th>
              {DEV_METRICS.map((metric) => {
                const spread = value[metric.id];
                const range = `${formatDevMetric(metric.id, spread.min)} to ${formatDevMetric(metric.id, spread.max)} ${metric.unit}`;
                return (
                  <td
                    key={metric.id}
                    className={CELL}
                    title={`Median of ${devSuiteInfo.samples} samples. Range: ${range}.`}
                  >
                    <span className="flex items-center gap-3">
                      <Bar
                        spread={spread}
                        scale={scale(metric.id)}
                        className={LPM_BAR[manager.id] ?? OTHER_BAR}
                      />
                      <span
                        className={cn(
                          "w-14 shrink-0 text-right",
                          spread.median === best(metric.id) && "font-semibold",
                        )}
                      >
                        {formatDevMetric(metric.id, spread.median)}
                      </span>
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
          {missing.map(({ manager, value }) => (
            <tr key={manager.id} className="group/row text-fd-muted-foreground">
              <th scope="row" className={cn(CELL, "text-left font-normal")}>
                <PackageManagerLabel manager={manager.id}>
                  {manager.label}
                </PackageManagerLabel>
              </th>
              <td
                colSpan={DEV_METRICS.length}
                className={cn(CELL, "text-[13px]")}
              >
                {value === "na" ? "Not run" : "No result"}.{" "}
                {devMissingReason(workload, value)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** All thirteen workloads on the selected platform, with a time / memory switch. */
export function DevBenchmarkOverview() {
  const { selection, metric, setMetric } = useDevBenchmarks();
  const metricInfo = devById(DEV_METRICS, metric);
  const bestLabel = metric === "time" ? "fastest" : "lowest";

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        <span className="text-xs font-medium text-fd-muted-foreground">
          Median {metricInfo.heading} on {describeDevSelection(selection)}
        </span>
        <Segmented
          legend="Metric"
          options={DEV_METRICS}
          value={metric}
          onChange={setMetric}
        />
      </div>
      <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-sm tabular-nums">
        <caption className="sr-only">
          {metricInfo.heading} across all dev workloads on{" "}
          {describeDevSelection(selection)}
        </caption>
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, "text-left")}>
              Workload
            </th>
            {DEV_MANAGERS.map((manager) => (
              <th
                key={manager.id}
                scope="col"
                className={cn(HEAD, "text-right")}
              >
                <span className="inline-flex justify-end">
                  <PackageManagerLabel manager={manager.id}>
                    {manager.label}
                  </PackageManagerLabel>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DEV_WORKLOADS.map((workload) => {
            const values = DEV_MANAGERS.map((manager) => ({
              manager,
              value: devResult(selection, workload.id, manager.id),
            }));
            const best = lowest(
              values
                .map(({ value }) =>
                  isDevMeasured(value) ? value[metric].median : Number.NaN,
                )
                .filter(Number.isFinite),
            );
            return (
              <tr key={workload.id} className="group/row">
                <th scope="row" className={cn(CELL, "text-left font-normal")}>
                  <a
                    href={`#${workload.anchor}`}
                    className="text-fd-foreground underline-offset-4 hover:underline"
                  >
                    {workload.label}
                  </a>
                </th>
                {values.map(({ manager, value }) => {
                  if (!isDevMeasured(value)) {
                    return (
                      <td
                        key={manager.id}
                        className={cn(
                          CELL,
                          "text-right text-xs text-fd-muted-foreground",
                        )}
                      >
                        {value === "na" ? "Not run" : "No result"}
                      </td>
                    );
                  }
                  const spread = value[metric];
                  const isBest = spread.median === best;
                  const ratio = best > 0 ? spread.median / best : 1;
                  const ratioLabel = isBest
                    ? bestLabel
                    : `${ratio.toFixed(1)}×`;
                  return (
                    <td
                      key={manager.id}
                      className={cn(CELL, "text-right", isBest && BEST_CELL)}
                      title={`Median of ${devSuiteInfo.samples} samples. Range: ${formatDevMetric(metric, spread.min)} to ${formatDevMetric(metric, spread.max)} ${metricInfo.unit}.`}
                    >
                      <span className={cn("block", isBest && "font-semibold")}>
                        {formatDevMetric(metric, spread.median)}
                      </span>
                      <span className="block text-[11px] text-fd-muted-foreground">
                        {ratioLabel}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
