"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Segmented } from "@/components/benchmarks/controls";
import { useBenchmarks } from "@/components/benchmarks/selection";
import { PackageManagerLabel } from "@/components/package-manager-label";
import {
  byId,
  COOLDOWNS,
  describeSelection,
  formatCount,
  formatMetric,
  isMeasured,
  MANAGERS,
  type ManagerId,
  METRICS,
  type Measurement,
  type MetricId,
  type Missing,
  missingReason,
  nodeModulesEntries,
  type Result,
  result,
  type Spread,
  STATES,
  type StateId,
  suiteInfo,
} from "@/lib/benchmarks/install-suite";
import { cn } from "@/lib/cn";

type Manager = (typeof MANAGERS)[number];
type Direction = "ascending" | "descending";

const LPM_BAR: Partial<Record<ManagerId, string>> = {
  lpm: "bg-[#2376E3] dark:bg-[#4C94F5]",
  firewall: "bg-[#2376E3]/55 dark:bg-[#4C94F5]/60",
};
const OTHER_BAR = "bg-fd-foreground/20";
const BEST_CELL = "bg-[#2376E3]/8 dark:bg-[#4C94F5]/12";

const HEAD =
  "border-b px-3 py-2 text-xs font-medium text-fd-muted-foreground whitespace-nowrap";
const CELL = "border-b px-3 py-2 group-last/row:border-b-0";

function ManagerName({ manager }: { manager: Manager }) {
  if (manager.id === "aube") {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span aria-hidden="true" className="size-5 shrink-0" />
        {manager.label}
      </span>
    );
  }
  return (
    <PackageManagerLabel manager={manager.id}>
      {manager.label}
    </PackageManagerLabel>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="not-prose my-6 overflow-x-auto rounded-xl border bg-fd-card">
      {children}
    </div>
  );
}

/**
 * A bar from zero to the median. Where the samples spread wide enough to
 * see, a thin line spans the fastest and the slowest one.
 */
function Bar({
  spread,
  scale,
  className,
}: {
  spread: Spread;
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

function MissingRow({
  manager,
  missing,
  reason,
  columns,
}: {
  manager: Manager;
  missing: Missing;
  reason: string;
  columns: number;
}) {
  return (
    <tr className="group/row text-fd-muted-foreground">
      <th scope="row" className={cn(CELL, "text-left font-normal")}>
        <ManagerName manager={manager} />
      </th>
      <td colSpan={columns} className={cn(CELL, "text-[13px]")}>
        {missing === "na" ? "Not run" : "No result"}. {reason}
      </td>
    </tr>
  );
}

function lowest(values: number[]) {
  return values.length > 0 ? Math.min(...values) : Number.NaN;
}

function highest(values: number[]) {
  return values.length > 0 ? Math.max(...values) : 0;
}

/** Time and memory for one install state, one row per package manager. */
export function BenchmarkState({ state }: { state: StateId }) {
  const { selection } = useBenchmarks();
  const [sort, setSort] = useState<{ metric: MetricId; direction: Direction }>({
    metric: "time",
    direction: "ascending",
  });

  const rows = MANAGERS.map((manager) => ({
    manager,
    value: result(selection, state, manager.id),
  }));
  const measured = rows
    .filter((row): row is { manager: Manager; value: Measurement } =>
      isMeasured(row.value),
    )
    .sort(
      (a, b) =>
        (a.value[sort.metric].median - b.value[sort.metric].median) *
        (sort.direction === "ascending" ? 1 : -1),
    );
  const missing = rows.filter(
    (row): row is { manager: Manager; value: Missing } =>
      !isMeasured(row.value),
  );
  const scale = (metric: MetricId) =>
    highest(measured.map((row) => row.value[metric].max));
  const best = (metric: MetricId) =>
    lowest(measured.map((row) => row.value[metric].median));

  return (
    <Card>
      <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-sm tabular-nums">
        <caption className="sr-only">
          {byId(STATES, state).label}: {describeSelection(selection)}
        </caption>
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, "text-left")}>
              Package manager
            </th>
            {METRICS.map((metric) => (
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
                <ManagerName manager={manager} />
              </th>
              {METRICS.map((metric) => {
                const spread = value[metric.id];
                const range = `${formatMetric(metric.id, spread.min)} to ${formatMetric(metric.id, spread.max)} ${metric.unit}`;
                return (
                  <td
                    key={metric.id}
                    className={CELL}
                    title={`Median of ${suiteInfo.samples} samples. Range: ${range}.`}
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
                        {formatMetric(metric.id, spread.median)}
                      </span>
                      <span className="sr-only">, range {range}</span>
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
          {missing.map(({ manager, value }) => (
            <MissingRow
              key={manager.id}
              manager={manager}
              missing={value}
              reason={missingReason(selection, manager.id, value)}
              columns={METRICS.length}
            />
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function MetricToggle({ children }: { children: ReactNode }) {
  const { metric, setMetric } = useBenchmarks();
  return (
    <div className="not-prose mt-6 -mb-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-fd-muted-foreground">{children}</p>
      <Segmented
        legend="Metric"
        options={METRICS}
        value={metric}
        onChange={setMetric}
      />
    </div>
  );
}

function ratio(value: number, best: number) {
  const times = value / best;
  return `${times >= 10 ? Math.round(times) : times.toFixed(1)}×`;
}

/** Every state in one grid, each cell compared with the best in its column. */
export function BenchmarkOverview() {
  const { selection, metric } = useBenchmarks();
  const unit = byId(METRICS, metric);

  const rows = MANAGERS.map((manager) => ({
    manager,
    cells: STATES.map((state) => result(selection, state.id, manager.id)),
  }));
  const median = (value: Result) =>
    isMeasured(value) ? value[metric].median : Number.POSITIVE_INFINITY;
  const shown = rows
    .filter((row) => row.cells.some(isMeasured))
    .sort((a, b) => median(a.cells[0]) - median(b.cells[0]));
  const empty = rows.filter((row) => !row.cells.some(isMeasured));
  const best = STATES.map((_, column) =>
    lowest(
      shown
        .map((row) => row.cells[column])
        .filter(isMeasured)
        .map(median),
    ),
  );

  return (
    <>
      <MetricToggle>
        {metric === "time"
          ? "Median wall time in milliseconds."
          : "Median peak memory in MiB."}{" "}
        Under each value: how many times the best in its column.
      </MetricToggle>
      <Card>
        <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-sm tabular-nums">
          <caption className="sr-only">
            {unit.heading} in every state: {describeSelection(selection)}
          </caption>
          <thead>
            <tr>
              <th scope="col" className={cn(HEAD, "text-left")}>
                Package manager
              </th>
              {STATES.map((state) => (
                <th
                  key={state.id}
                  scope="col"
                  className={cn(HEAD, "text-right whitespace-normal")}
                >
                  <a
                    href={`#${state.anchor}`}
                    className="hover:text-fd-foreground hover:underline"
                  >
                    {state.label}
                  </a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ manager, cells }) => (
              <tr key={manager.id} className="group/row">
                <th scope="row" className={cn(CELL, "text-left font-normal")}>
                  <ManagerName manager={manager} />
                </th>
                {cells.map((value, column) => {
                  const state = STATES[column];
                  if (!isMeasured(value)) {
                    return (
                      <td
                        key={state.id}
                        className={cn(
                          CELL,
                          "text-right text-fd-muted-foreground",
                        )}
                        title={missingReason(selection, manager.id, value)}
                      >
                        —<span className="sr-only"> no result</span>
                      </td>
                    );
                  }
                  const isBest = median(value) === best[column];
                  return (
                    <td
                      key={state.id}
                      className={cn(CELL, "text-right", isBest && BEST_CELL)}
                    >
                      <span className={cn("block", isBest && "font-semibold")}>
                        {formatMetric(metric, median(value))}
                      </span>
                      <span className="block text-xs text-fd-muted-foreground">
                        {isBest
                          ? metric === "time"
                            ? "fastest"
                            : "lowest"
                          : ratio(median(value), best[column])}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
            {empty.map(({ manager, cells }) => (
              <MissingRow
                key={manager.id}
                manager={manager}
                missing={cells[0] as Missing}
                reason={missingReason(
                  selection,
                  manager.id,
                  cells[0] as Missing,
                )}
                columns={STATES.length}
              />
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

/** First install under each release cooldown, on one shared scale. */
export function BenchmarkCooldown() {
  const { selection, select, metric } = useBenchmarks();
  const unit = byId(METRICS, metric);

  const rows = MANAGERS.map((manager) => ({
    manager,
    cells: COOLDOWNS.map((cooldown) =>
      result(
        { ...selection, cooldown: cooldown.id },
        "first-install",
        manager.id,
      ),
    ),
  }));
  const median = (value: Result) =>
    isMeasured(value) ? value[metric].median : Number.POSITIVE_INFINITY;
  const shown = rows
    .filter((row) => row.cells.some(isMeasured))
    .sort((a, b) => median(a.cells[0]) - median(b.cells[0]));
  const empty = rows.filter((row) => !row.cells.some(isMeasured));
  const scale = highest(
    shown.flatMap((row) => row.cells.filter(isMeasured).map(median)),
  );

  return (
    <>
      <MetricToggle>
        {metric === "time"
          ? "Median wall time of a first install, in milliseconds."
          : "Median peak memory of a first install, in MiB."}
      </MetricToggle>
      <Card>
        <table className="w-full min-w-[38rem] table-fixed border-separate border-spacing-0 text-sm tabular-nums">
          <caption className="sr-only">
            First install, {unit.heading}, by release cooldown:{" "}
            {describeSelection({ ...selection, cooldown: "default" })}
          </caption>
          <thead>
            <tr>
              <th scope="col" className={cn(HEAD, "w-[13rem] text-left")}>
                Package manager
              </th>
              {COOLDOWNS.map((cooldown) => {
                const active = cooldown.id === selection.cooldown;
                return (
                  <th key={cooldown.id} scope="col" className={HEAD}>
                    <button
                      type="button"
                      aria-pressed={active}
                      title={`Show every table with ${cooldown.detail}`}
                      className={cn(
                        "cursor-pointer rounded-sm text-left transition-colors hover:text-fd-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fd-primary",
                        active && "font-semibold text-fd-foreground",
                      )}
                      onClick={() => select({ cooldown: cooldown.id })}
                    >
                      {cooldown.label}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ manager, cells }) => (
              <tr key={manager.id} className="group/row">
                <th scope="row" className={cn(CELL, "text-left font-normal")}>
                  <ManagerName manager={manager} />
                </th>
                {cells.map((value, column) => {
                  const cooldown = COOLDOWNS[column];
                  const active = cooldown.id === selection.cooldown;
                  if (!isMeasured(value)) {
                    return (
                      <td
                        key={cooldown.id}
                        className={cn(
                          CELL,
                          "text-[13px] text-fd-muted-foreground",
                          active && "bg-fd-muted/60",
                        )}
                        title={missingReason(
                          { ...selection, cooldown: cooldown.id },
                          manager.id,
                          value,
                        )}
                      >
                        {value === "na" ? "No flag" : "No result"}
                      </td>
                    );
                  }
                  return (
                    <td
                      key={cooldown.id}
                      className={cn(CELL, active && "bg-fd-muted/60")}
                    >
                      <span className="block">
                        {formatMetric(metric, median(value))}
                      </span>
                      <span className="mt-1 flex">
                        <Bar
                          spread={{
                            median: median(value),
                            min: median(value),
                            max: median(value),
                          }}
                          scale={scale}
                          className={cn(
                            LPM_BAR[manager.id] ?? OTHER_BAR,
                            "h-1.5",
                          )}
                        />
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
            {empty.map(({ manager, cells }) => (
              <MissingRow
                key={manager.id}
                manager={manager}
                missing={cells[0] as Missing}
                reason={missingReason(
                  { ...selection, cooldown: "default" },
                  manager.id,
                  cells[0] as Missing,
                )}
                columns={COOLDOWNS.length}
              />
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

/** How many entries each first install left in `node_modules`. */
export function BenchmarkEntries() {
  const { selection } = useBenchmarks();
  const rows = MANAGERS.flatMap((manager) => {
    const entries = nodeModulesEntries(selection, manager.id);
    return entries === undefined ? [] : [{ manager, entries }];
  }).sort((a, b) => a.entries - b.entries);
  const scale = highest(rows.map((row) => row.entries));

  return (
    <Card>
      <table className="w-full min-w-[26rem] border-separate border-spacing-0 text-sm tabular-nums">
        <caption className="sr-only">
          Entries in node_modules after a first install:{" "}
          {describeSelection(selection)}
        </caption>
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, "text-left")}>
              Package manager
            </th>
            <th scope="col" className={cn(HEAD, "w-[60%] text-right")}>
              Entries in node_modules
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ manager, entries }) => (
            <tr key={manager.id} className="group/row">
              <th scope="row" className={cn(CELL, "text-left font-normal")}>
                <ManagerName manager={manager} />
              </th>
              <td className={CELL}>
                <span className="flex items-center gap-3">
                  <Bar
                    spread={{ median: entries, min: entries, max: entries }}
                    scale={scale}
                    className={LPM_BAR[manager.id] ?? OTHER_BAR}
                  />
                  <span className="w-14 shrink-0 text-right">
                    {formatCount(entries)}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
