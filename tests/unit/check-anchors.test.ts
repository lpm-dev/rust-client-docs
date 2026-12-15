import { describe, expect, it } from "vitest";
import {
  brokenAnchorLinks,
  headingIds,
  routeOf,
} from "../../scripts/check-anchors.mjs";

describe("headingIds", () => {
  it("slugs headings as the site does, keeping code text and numbering duplicates", () => {
    const mdx = [
      "---",
      "title: Commands",
      "# not a heading in frontmatter",
      "---",
      "## Global commands",
      "### `lpm why <package>`",
      "## Flags",
      "## Flags",
      "## Custom [#chosen-id]",
      "```sh",
      "## inside a code block",
      "```",
      '<div id="element-id" />',
    ].join("\n");

    expect([...headingIds(mdx)]).toEqual([
      "global-commands",
      "lpm-why-package",
      "flags",
      "flags-1",
      "chosen-id",
      "element-id",
    ]);
  });
});

describe("brokenAnchorLinks", () => {
  const pages = new Map([
    [
      "/docs/packages/uninstall",
      "## Global commands\n\nSee [flags](#flags).\n\n## Flags\n",
    ],
    [
      "/docs/packages/cache",
      [
        "Run [`lpm uninstall -g`](/docs/packages/uninstall#global-commands).",
        "A stale [link](/docs/packages/uninstall#global) and [a page](/docs/missing#x).",
        "Same page: [here](#nowhere). Code: `[not a link](#nothing)`.",
        "```md",
        "[in a fence](#fenced)",
        "```",
        "[external](https://example.com/page#anchor)",
      ].join("\n"),
    ],
  ]);

  it("reports links to a heading or page that doesn't exist, and nothing in code", () => {
    expect(brokenAnchorLinks(pages)).toEqual([
      {
        page: "/docs/packages/cache",
        target: "/docs/packages/uninstall#global",
        reason: "no such heading",
      },
      {
        page: "/docs/packages/cache",
        target: "/docs/missing#x",
        reason: "no such page",
      },
      {
        page: "/docs/packages/cache",
        target: "#nowhere",
        reason: "no such heading",
      },
    ]);
  });
});

describe("routeOf", () => {
  it("maps content paths to docs routes", () => {
    expect(routeOf("packages/install.mdx")).toBe("/docs/packages/install");
    expect(routeOf("packages/index.mdx")).toBe("/docs/packages");
    expect(routeOf("index.mdx")).toBe("/docs");
  });
});
