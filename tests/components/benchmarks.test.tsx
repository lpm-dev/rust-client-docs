/* @vitest-environment jsdom */

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BenchmarkControls,
  BenchmarkSelection,
} from "@/components/benchmarks/controls";
import { BenchmarkExplorer } from "@/components/benchmarks/selection";
import {
  BenchmarkCooldown,
  BenchmarkEntries,
  BenchmarkOverview,
  BenchmarkState,
} from "@/components/benchmarks/tables";

beforeEach(() => window.history.replaceState(null, "", "/docs/benchmarks"));
afterEach(cleanup);

function Page() {
  return (
    <BenchmarkExplorer>
      <BenchmarkControls />
      <BenchmarkSelection />
      <BenchmarkOverview />
      <BenchmarkState state="first-install" />
      <BenchmarkCooldown />
      <BenchmarkEntries />
    </BenchmarkExplorer>
  );
}

function firstInstall() {
  return screen.getByRole("table", { name: /^First install: / });
}

function managers(table: HTMLElement) {
  return within(table)
    .getAllByRole("rowheader")
    .map((cell) => cell.textContent);
}

function row(table: HTMLElement, manager: string) {
  const header = within(table).getByRole("rowheader", { name: manager });
  return header.closest("tr") as HTMLElement;
}

describe("the install benchmarks", () => {
  it("opens on the T3 app, macOS and product defaults, fastest first", () => {
    render(<Page />);
    const table = firstInstall();
    expect(table.querySelector("caption")?.textContent).toBe(
      "First install: T3 app on macOS with product defaults",
    );
    expect(managers(table).slice(0, 3)).toEqual([
      "LPM CLI",
      "LPM Firewall Enabled",
      "Bun",
    ]);
    expect(row(table, "LPM CLI").textContent).toContain("1,514");
    expect(row(table, "LPM CLI").textContent).toContain("91.4");
  });

  it("keeps a manager without a result last, with the reason", () => {
    render(<Page />);
    const table = firstInstall();
    expect(managers(table).at(-1)).toBe("Aube");
    expect(row(table, "Aube").textContent).toBe(
      "AubeNo result. Its default trust policy rejected next-auth@5.0.0-beta.30.",
    );
  });

  it("sorts by memory and reverses on a second click", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const table = firstInstall();
    await user.click(
      within(table).getByRole("button", {
        name: /Peak memory.*lowest first/,
      }),
    );
    expect(managers(table)[0]).toBe("LPM CLI");
    expect(table.querySelector("[aria-sort]")?.textContent).toBe(
      "Peak memory (MiB)",
    );

    await user.click(
      within(table).getByRole("button", {
        name: /Peak memory.*highest first/,
      }),
    );
    expect(managers(table)[0]).toBe("Yarn");
    expect(managers(table).at(-1)).toBe("Aube");
  });

  it("marks only the lowest median in a column", () => {
    render(<Page />);
    const bold = firstInstall().querySelectorAll(".font-semibold");
    expect([...bold].map((cell) => cell.textContent)).toEqual([
      "1,514",
      "91.4",
    ]);
  });

  it("draws the sample range only where it is wide enough to see", () => {
    render(<Page />);
    const [time, memory] = within(row(firstInstall(), "Deno")).getAllByRole(
      "cell",
    );
    expect(time.title).toBe("Median of 5 samples. Range: 3,334 to 5,761 ms.");
    expect(time.querySelectorAll("[data-range]")).toHaveLength(1);
    expect(memory.title).toBe(
      "Median of 5 samples. Range: 737.7 to 751.9 MiB.",
    );
    expect(memory.querySelectorAll("[data-range]")).toHaveLength(0);
  });

  it("follows the bar and keeps the choice in the address", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("radio", { name: "Monorepo" }));
    await user.click(screen.getByRole("radio", { name: "Linux" }));
    await user.click(screen.getByRole("radio", { name: "7 days" }));

    expect(window.location.search).toBe(
      "?fixture=monorepo&os=linux&cooldown=7d",
    );
    const table = firstInstall();
    expect(table.querySelector("caption")?.textContent).toBe(
      "First install: Monorepo on Linux with a 7-day release cooldown",
    );
    expect(row(table, "npm").textContent).toBe(
      "npmNo result. Exited with an error before it installed anything.",
    );
    expect(row(table, "vlt").textContent).toBe(
      "vltNot run. Has no flag for a minimum release age.",
    );

    await user.click(screen.getByRole("radio", { name: "T3 app" }));
    await user.click(screen.getByRole("radio", { name: "macOS" }));
    await user.click(screen.getByRole("radio", { name: "Default" }));
    expect(window.location.search).toBe("");
  });

  it("links the selected project to its source", async () => {
    const user = userEvent.setup();
    render(<Page />);
    expect(
      screen.getByRole("link", { name: "package.json" }).getAttribute("href"),
    ).toContain("/bench/audit-fixtures/t3-install/package.json");

    await user.click(screen.getByRole("radio", { name: "Monorepo" }));
    const link = screen.getByRole("link", { name: "create-t3-turbo" });
    expect(link.getAttribute("href")).toBe(
      "https://github.com/t3-oss/create-t3-turbo/tree/8f945b7bb3bfb3ca8358d48b1ff0214079bc11ee",
    );
    expect(link.closest("p")?.textContent).toBe(
      "Monorepo (create-t3-turbo, 13 workspace packages) on macOS (Apple M5 Pro, 48 GiB RAM, APFS), with product defaults.",
    );

    await user.click(screen.getByRole("radio", { name: "Storybook + Radix" }));
    expect(screen.queryByRole("link", { name: "create-t3-turbo" })).toBeNull();
  });

  it("opens the view a link names", () => {
    window.history.replaceState(null, "", "/docs/benchmarks?fixture=storybook");
    render(<Page />);
    expect(
      screen
        .getByRole("radio", { name: "Storybook + Radix" })
        .matches(":checked"),
    ).toBe(true);
    expect(row(firstInstall(), "LPM CLI").textContent).toContain("1,557");
  });

  it("compares each state with the best in its column", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const table = screen.getByRole("table", { name: /^Wall time/ });
    const bun = within(row(table, "Bun")).getAllByRole("cell");
    expect(bun[0].textContent).toBe("2,0631.4×");
    const lpm = within(row(table, "LPM CLI")).getAllByRole("cell");
    expect(lpm[0].textContent).toBe("1,514fastest");

    await user.click(screen.getAllByRole("radio", { name: "Memory" })[0]);
    const memory = screen.getByRole("table", { name: /^Peak memory/ });
    expect(within(row(memory, "Bun")).getAllByRole("cell")[3].textContent).toBe(
      "10.6lowest",
    );
  });

  it("shows the first install under each cooldown and selects one", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const table = screen.getByRole("table", { name: /by release cooldown/ });
    expect(
      within(row(table, "Bun"))
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["2,063", "4,422", "4,284", "4,310"]);
    expect(
      within(row(table, "vlt"))
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["6,153", "No flag", "No flag", "No flag"]);

    await user.click(within(table).getByRole("button", { name: "3 days" }));
    expect(window.location.search).toBe("?cooldown=3d");
    expect(
      within(table)
        .getByRole("button", { name: "3 days" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("counts the entries each first install left", () => {
    render(<Page />);
    const table = screen.getByRole("table", { name: /^Entries in/ });
    expect(managers(table)[0]).toBe("LPM CLI");
    expect(row(table, "LPM CLI").textContent).toBe("LPM CLI40");
    expect(managers(table)).not.toContain("Aube");
  });
});
