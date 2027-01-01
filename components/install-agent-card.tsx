"use client";

import { ArrowUpRight, Check, Copy, Terminal } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export const T3_CODE_NEW_URL = "https://app.t3.codes/new";

export const DEFAULT_INSTALL_AGENT_PROMPT =
  "Install LPM CLI on this computer by following https://cli.lpm.dev/docs/installation.mdx. Detect my operating system, architecture, and installed tools (Homebrew, npm, or curl). Choose the best installation method and run it without sudo. After installation, run `lpm --version` and `lpm doctor` and report the results. If `lpm` is not on PATH, give me the shell command to reload my shell. Do not log in or change any project files unless I ask.";

const RESET_MS = 2000;

type CopyState = "idle" | "copied" | "error";

export function buildT3CodeUrl(prompt: string): string {
  return `${T3_CODE_NEW_URL}?prompt=${encodeURIComponent(prompt)}`;
}

export function InstallAgentCard({
  prompt = DEFAULT_INSTALL_AGENT_PROMPT,
}: {
  prompt?: string;
}) {
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copyPrompt() {
    let nextState: CopyState = "copied";

    try {
      if (!navigator.clipboard) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(prompt);
    } catch {
      nextState = "error";
    }

    setCopyState(nextState);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState("idle"), RESET_MS);
  }

  const statusMessage =
    copyState === "copied"
      ? "Install prompt copied to clipboard."
      : copyState === "error"
        ? "Could not copy the install prompt. Open View prompt and copy it manually."
        : "";

  const t3CodeHref = buildT3CodeUrl(prompt);

  return (
    <div className="not-prose my-6 rounded-2xl border border-fd-border bg-fd-card p-4 text-fd-card-foreground sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-fd-background text-fd-foreground">
            <Terminal aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold">
              Let your coding agent install LPM CLI
            </p>
            <p className="mt-1 text-sm leading-relaxed text-fd-muted-foreground">
              Launch T3 Code with a prepared prompt, or copy the prompt for
              Claude Code, Codex, or Cursor.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <a
            href={t3CodeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-fd-primary px-3.5 py-2 text-sm font-medium text-fd-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-ring"
          >
            Open in T3 Code
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
          <button
            type="button"
            onClick={() => void copyPrompt()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-fd-border bg-fd-background px-3.5 py-2 text-sm font-medium text-fd-foreground transition-colors hover:bg-fd-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-ring"
          >
            {copyState === "copied" ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
            {copyState === "copied"
              ? "Copied"
              : copyState === "error"
                ? "Copy failed"
                : "Copy prompt"}
          </button>
        </div>
      </div>

      <details className="mt-4 border-t border-fd-border pt-3">
        <summary className="cursor-pointer select-none text-sm font-medium text-fd-muted-foreground transition-colors hover:text-fd-foreground">
          View prompt
        </summary>
        <pre className="mt-2.5 overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-fd-border bg-fd-background p-3 font-mono text-xs leading-relaxed text-fd-muted-foreground">
          {prompt}
        </pre>
      </details>

      <span className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </span>
    </div>
  );
}
