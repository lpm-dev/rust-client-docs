"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type DevMetricId,
  type DevSelection,
  parseDevSelection,
  withDevSelection,
} from "@/lib/benchmarks/dev-suite";

const SELECTION_EVENT = "dev-benchmarks:selection";

type DevBenchmarks = {
  selection: DevSelection;
  select: (change: Partial<DevSelection>) => void;
  metric: DevMetricId;
  setMetric: (metric: DevMetricId) => void;
};

const DevBenchmarksContext = createContext<DevBenchmarks | null>(null);

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(SELECTION_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(SELECTION_EVENT, onChange);
  };
}

/**
 * Holds which platform the dev benchmarks page shows. The selection lives in
 * the query string so a link opens the same view.
 */
export function DevBenchmarkExplorer({ children }: { children: ReactNode }) {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  const selection = useMemo(() => parseDevSelection(search), [search]);
  const [metric, setMetric] = useState<DevMetricId>("time");

  const select = useCallback((change: Partial<DevSelection>) => {
    const { pathname, search, hash } = window.location;
    const next = { ...parseDevSelection(search), ...change };
    window.history.replaceState(
      window.history.state,
      "",
      `${pathname}${withDevSelection(search, next)}${hash}`,
    );
    window.dispatchEvent(new Event(SELECTION_EVENT));
  }, []);

  const value = useMemo(
    () => ({ selection, select, metric, setMetric }),
    [selection, select, metric],
  );

  return (
    <DevBenchmarksContext.Provider value={value}>
      <div>{children}</div>
    </DevBenchmarksContext.Provider>
  );
}

export function useDevBenchmarks(): DevBenchmarks {
  const value = useContext(DevBenchmarksContext);
  if (!value) {
    throw new Error(
      "Dev benchmark components belong inside <DevBenchmarkExplorer>.",
    );
  }
  return value;
}
