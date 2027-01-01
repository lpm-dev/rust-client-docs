/* @vitest-environment jsdom */

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildT3CodeUrl,
  DEFAULT_INSTALL_AGENT_PROMPT,
  InstallAgentCard,
} from "@/components/install-agent-card";

function setClipboard(
  clipboard: { writeText: ReturnType<typeof vi.fn> } | undefined,
) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: clipboard,
  });
}

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  setClipboard(undefined);
  vi.restoreAllMocks();
});

describe("InstallAgentCard", () => {
  it("links Open in T3 Code to app.t3.codes with the encoded install prompt", () => {
    render(<InstallAgentCard />);

    const link = screen.getByRole("link", { name: "Open in T3 Code" });
    expect(link.getAttribute("href")).toBe(
      buildT3CodeUrl(DEFAULT_INSTALL_AGENT_PROMPT),
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText(DEFAULT_INSTALL_AGENT_PROMPT)).toBeTruthy();
  });

  it("copies the install prompt and announces success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    render(<InstallAgentCard />);
    const button = screen.getByRole("button", { name: "Copy prompt" });

    await userEvent.click(button);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(DEFAULT_INSTALL_AGENT_PROMPT);
      expect(button.textContent).toBe("Copied");
    });
    expect(screen.getByRole("status").textContent).toBe(
      "Install prompt copied to clipboard.",
    );
  });

  it("reports failure when clipboard access is unavailable or rejected", async () => {
    setClipboard(undefined);

    render(<InstallAgentCard />);
    const button = screen.getByRole("button", { name: "Copy prompt" });

    await userEvent.click(button);

    await waitFor(() => expect(button.textContent).toBe("Copy failed"));
    expect(screen.getByRole("status").textContent).toContain(
      "Open View prompt and copy it manually.",
    );
  });

  it("resets the copy button label after the timeout", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    render(<InstallAgentCard />);
    const button = screen.getByRole("button", { name: "Copy prompt" });

    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });
    expect(button.textContent).toBe("Copied");

    act(() => vi.advanceTimersByTime(2000));
    expect(button.textContent).toBe("Copy prompt");
  });
});
