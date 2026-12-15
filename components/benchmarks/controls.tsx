"use client";

import { useId } from "react";
import { useBenchmarks } from "@/components/benchmarks/selection";
import {
  byId,
  COOLDOWNS,
  FIXTURES,
  PLATFORMS,
  suiteInfo,
} from "@/lib/benchmarks/install-suite";
import { cn } from "@/lib/cn";

type Option<T extends string> = { id: T; label: string };

/** Radio buttons drawn as one segmented control. */
export function Segmented<T extends string>({
  legend,
  options,
  value,
  onChange,
  className,
}: {
  legend: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset
      className={cn(
        "inline-flex min-w-0 rounded-lg bg-fd-muted p-0.5 text-[13px]",
        className,
      )}
    >
      <legend className="sr-only">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.id}
          className="cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-fd-muted-foreground transition-colors hover:text-fd-foreground has-checked:bg-fd-background has-checked:font-medium has-checked:text-fd-foreground has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-fd-primary"
        >
          <input
            type="radio"
            name={name}
            value={option.id}
            checked={option.id === value}
            onChange={() => onChange(option.id)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

/** The same choice as a menu, for screens too narrow for three controls. */
function Menu<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      className="min-w-0 flex-1 rounded-lg border bg-fd-background px-2 py-1.5 text-[13px] text-fd-foreground"
    >
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

const FIXTURE_MENU = FIXTURES.map(({ id, label }) => ({
  id,
  label: label.split(" + ")[0],
}));
const COOLDOWN_MENU = COOLDOWNS.map(({ id, label }) => ({
  id,
  label: id === "default" ? "No cooldown" : `${label} cooldown`,
}));

/**
 * The bar that stays under the site header while the results scroll: the
 * fixture on the left, the platform and the release cooldown on the right.
 */
export function BenchmarkControls() {
  const { selection, select } = useBenchmarks();
  const fixture = (id: typeof selection.fixture) => select({ fixture: id });
  const platform = (id: typeof selection.platform) => select({ platform: id });
  const cooldown = (id: typeof selection.cooldown) => select({ cooldown: id });

  return (
    <div className="not-prose sticky top-(--fd-docs-row-3) z-[5] -mx-4 border-b bg-fd-background/90 px-4 py-2.5 backdrop-blur-sm">
      <div className="hidden flex-wrap items-center justify-between gap-x-4 gap-y-2 md:flex">
        <Segmented
          legend="Fixture"
          options={FIXTURES}
          value={selection.fixture}
          onChange={fixture}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            legend="Platform"
            options={PLATFORMS}
            value={selection.platform}
            onChange={platform}
          />
          <Segmented
            legend="Release cooldown"
            options={COOLDOWNS}
            value={selection.cooldown}
            onChange={cooldown}
          />
        </div>
      </div>
      <div className="flex gap-2 md:hidden">
        <Menu
          label="Fixture"
          options={FIXTURE_MENU}
          value={selection.fixture}
          onChange={fixture}
        />
        <Menu
          label="Platform"
          options={PLATFORMS}
          value={selection.platform}
          onChange={platform}
        />
        <Menu
          label="Release cooldown"
          options={COOLDOWN_MENU}
          value={selection.cooldown}
          onChange={cooldown}
        />
      </div>
    </div>
  );
}

/** One line that says what the tables below it show. */
export function BenchmarkSelection() {
  const { selection } = useBenchmarks();
  const fixture = byId(FIXTURES, selection.fixture);
  const platform = byId(PLATFORMS, selection.platform);
  const host = suiteInfo.platforms[selection.platform];
  const machine =
    selection.platform === "macos"
      ? `${host.cpu}, ${host.memoryGiB} GiB RAM, APFS`
      : `arm64 virtual machine, ${host.memoryGiB} GiB RAM, ext4`;

  return (
    <>
      <p className="text-sm text-fd-muted-foreground" aria-live="polite">
        <strong>{fixture.label}</strong> (
        {fixture.source && (
          <>
            <a href={fixture.source.href} rel="noreferrer" target="_blank">
              {fixture.source.label}
            </a>
            ,{" "}
          </>
        )}
        {fixture.detail}) on {platform.label} ({machine}), with{" "}
        {byId(COOLDOWNS, selection.cooldown).detail}.
      </p>
      <p>
        Choose a project, a platform, and a{" "}
        <a href="#release-cooldown">release cooldown</a> in the bar above. Every
        table on this page follows the choice, and the address of the page keeps
        it.
      </p>
    </>
  );
}
