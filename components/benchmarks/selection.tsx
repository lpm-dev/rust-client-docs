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
  type MetricId,
  parseSelection,
  type Selection,
  withSelection,
} from "@/lib/benchmarks/install-suite";

const SELECTION_EVENT = "benchmarks:selection";

type Benchmarks = {
  selection: Selection;
  select: (change: Partial<Selection>) => void;
  /** The metric of the tables that have room for only one. */
  metric: MetricId;
  setMetric: (metric: MetricId) => void;
};

const BenchmarksContext = createContext<Benchmarks | null>(null);

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(SELECTION_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(SELECTION_EVENT, onChange);
  };
}

/**
 * Holds which fixture, platform and cooldown the page shows. The selection
 * lives in the query string, so a link opens the same view. The server and
 * the first client render both show the default view.
 */
export function BenchmarkExplorer({ children }: { children: ReactNode }) {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  const selection = useMemo(() => parseSelection(search), [search]);
  const [metric, setMetric] = useState<MetricId>("time");

  const select = useCallback((change: Partial<Selection>) => {
    const { pathname, search, hash } = window.location;
    const next = { ...parseSelection(search), ...change };
    window.history.replaceState(
      window.history.state,
      "",
      `${pathname}${withSelection(search, next)}${hash}`,
    );
    window.dispatchEvent(new Event(SELECTION_EVENT));
  }, []);

  const value = useMemo(
    () => ({ selection, select, metric, setMetric }),
    [selection, select, metric],
  );

  return (
    <BenchmarksContext.Provider value={value}>
      <div>{children}</div>
    </BenchmarksContext.Provider>
  );
}

export function useBenchmarks(): Benchmarks {
  const value = useContext(BenchmarksContext);
  if (!value) {
    throw new Error("Benchmark components belong inside <BenchmarkExplorer>.");
  }
  return value;
}
