/* @vitest-environment jsdom */

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DevBenchmarkControls,
  DevBenchmarkSelection,
} from "@/components/benchmarks/dev-controls";
import { DevBenchmarkExplorer } from "@/components/benchmarks/dev-selection";
import {
  DevBenchmarkOverview,
  DevBenchmarkWorkload,
} from "@/components/benchmarks/dev-tables";

beforeEach(() => window.history.replaceState(null, "", "/docs/dev-benchmarks"));
afterEach(cleanup);

function Page() {
  return (
    <DevBenchmarkExplorer>
      <DevBenchmarkControls />
      <DevBenchmarkSelection />
      <DevBenchmarkOverview />
      <DevBenchmarkWorkload workload="fmt-prettier" />
      <DevBenchmarkWorkload workload="test-bun" />
    </DevBenchmarkExplorer>
  );
}

function prettierTable() {
  return screen.getByRole("table", { name: /^Format check: Prettier:/ });
}

function testBunTable() {
  return screen.getByRole("table", { name: /^Zero-config test: bun:test:/ });
}

function managers(table: HTMLElement) {
  return within(table)
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent);
}

function row(table: HTMLElement, label: string) {
  const header = within(table).getByRole("rowheader", { name: label });
  return header.closest("tr") as HTMLElement;
}

describe("the dev benchmarks", () => {
  it("opens on macOS with LPM CLI fastest on Prettier format check", () => {
    render(<Page />);
    const table = prettierTable();
    expect(table.querySelector("caption")?.textContent).toBe(
      "Format check: Prettier: macOS",
    );
    expect(managers(table)).toEqual(["LPM CLI", "Bun", "pnpm", "npm"]);
    expect(row(table, "LPM CLI").textContent).toContain("58.0");
  });

  it("keeps managers without a zero-config test runner last with a reason", () => {
    render(<Page />);
    const table = testBunTable();
    expect(managers(table).slice(-2)).toEqual(["pnpm", "npm"]);
    expect(row(table, "pnpm").textContent).toBe(
      "pnpmNot run. Requires a scripts.test entry in package.json.",
    );
  });

  it("sorts by peak memory and reverses on a second click", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const table = prettierTable();
    await user.click(
      within(table).getByRole("button", {
        name: /Peak memory.*lowest first/,
      }),
    );
    expect(managers(table)[0]).toBe("Bun");
    expect(table.querySelector("[aria-sort]")?.textContent).toBe(
      "Peak memory (MiB)",
    );

    await user.click(
      within(table).getByRole("button", {
        name: /Peak memory.*highest first/,
      }),
    );
    expect(managers(table)[0]).toBe("pnpm");
  });

  it("switches to Linux and updates the URL query string", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("radio", { name: "Linux" }));
    expect(window.location.search).toBe("?os=linux");
    expect(prettierTable().querySelector("caption")?.textContent).toBe(
      "Format check: Prettier: Linux",
    );
    expect(row(prettierTable(), "LPM CLI").textContent).toContain("28.4");

    await user.click(screen.getByRole("radio", { name: "macOS" }));
    expect(window.location.search).toBe("");
  });

  it("switches the overview table between Time and Memory", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const timeTable = screen.getByRole("table", { name: /^Wall time/ });
    expect(
      within(row(timeTable, "Format check: Prettier")).getAllByRole("cell")[0]
        .textContent,
    ).toBe("58.0fastest");

    await user.click(screen.getByRole("radio", { name: "Memory" }));
    const memTable = screen.getByRole("table", { name: /^Peak memory/ });
    expect(
      within(row(memTable, "Format check: Prettier")).getAllByRole("cell")[1]
        .textContent,
    ).toBe("44.6lowest");
  });
});
