"use client";

import { Segmented } from "@/components/benchmarks/controls";
import { useDevBenchmarks } from "@/components/benchmarks/dev-selection";
import {
  DEV_PLATFORMS,
  devById,
  devSuiteInfo,
} from "@/lib/benchmarks/dev-suite";

/** Sticky bar under the site header for choosing macOS or Linux. */
export function DevBenchmarkControls() {
  const { selection, select } = useDevBenchmarks();

  return (
    <div className="not-prose sticky top-(--fd-docs-row-3) z-[5] -mx-4 border-b bg-fd-background/90 px-4 py-2.5 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="text-[13px] text-fd-muted-foreground">Platform</span>
        <Segmented
          legend="Platform"
          options={DEV_PLATFORMS}
          value={selection.platform}
          onChange={(platform) => select({ platform })}
        />
      </div>
    </div>
  );
}

/** One line that says which platform and host the tables below show. */
export function DevBenchmarkSelection() {
  const { selection } = useDevBenchmarks();
  const platform = devById(DEV_PLATFORMS, selection.platform);
  const host = devSuiteInfo.platforms[selection.platform];
  const machine =
    selection.platform === "macos"
      ? `${host.cpu}, ${host.memoryGiB} GiB RAM, ${host.filesystem.toUpperCase()}`
      : `arm64 virtual machine, ${host.memoryGiB} GiB RAM, ${host.filesystem}`;

  return (
    <>
      <p className="text-sm text-fd-muted-foreground" aria-live="polite">
        <strong>{platform.label}</strong> ({machine}), Node.js {host.node}.
      </p>
      <p>
        Choose macOS or Linux in the bar above. Every table on this page follows
        the choice, and the page address keeps it.
      </p>
    </>
  );
}
