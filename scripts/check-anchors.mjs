#!/usr/bin/env node

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import GithubSlugger from "github-slugger";

const DOCS_DIR = path.join(process.cwd(), "content", "docs");

// Matches fumadocs-core's custom heading ID, as in `## Title [#id]`.
const CUSTOM_ID = /\s*\[#(?<slug>[^\]]+?)]\s*$/;
const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const LINK =
  /\]\((?<target>[^)\s]+)(?:\s+"[^"]*")?\)|\bhref=["'](?<href>[^"']+)["']/g;
const ELEMENT_ID = /\bid=["']([^"']+)["']/g;

/** `mdx` without its leading frontmatter block. */
function withoutFrontmatter(mdx) {
  const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(mdx);
  return match ? mdx.slice(match[0].length) : mdx;
}

/** The lines of `mdx` outside fenced code blocks and its frontmatter. */
function proseLines(mdx) {
  const lines = [];
  let fenced = false;
  for (const line of withoutFrontmatter(mdx).split("\n")) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (!fenced) lines.push(line);
  }
  return lines;
}

/** The text a heading shows, which the site slugs: code keeps its content as written, links their text, and markup goes. */
function headingText(markdown) {
  return markdown
    .split(/(`[^`]*`)/)
    .map((part, index) =>
      index % 2 === 1
        ? part.slice(1, -1)
        : part
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
            .replace(/<[^>]+>/g, "")
            .replace(/(\*\*|\*)(\S(?:[^*]*\S)?)\1/g, "$2"),
    )
    .join("")
    .trim();
}

/**
 * The anchor IDs a page has: each heading's slug, as fumadocs-core makes it with github-slugger (duplicates
 * numbered in document order, a custom `[#id]` slugged in place of the text), and each element `id`.
 */
export function headingIds(mdx) {
  const slugger = new GithubSlugger();
  const ids = new Set();
  for (const line of proseLines(mdx)) {
    const heading = HEADING.exec(line);
    if (heading) {
      const custom = CUSTOM_ID.exec(heading[2]);
      ids.add(
        slugger.slug(custom ? custom.groups.slug : headingText(heading[2])),
      );
    }
    for (const match of line.matchAll(ELEMENT_ID)) ids.add(match[1]);
  }
  return ids;
}

/**
 * The links with an anchor that point at a docs page or heading that doesn't exist. `pages` maps each route, such
 * as `/docs/packages/install`, to its MDX. Links in code are not links.
 */
export function brokenAnchorLinks(pages) {
  const ids = new Map(
    [...pages].map(([route, mdx]) => [route, headingIds(mdx)]),
  );
  const broken = [];
  for (const [route, mdx] of pages) {
    for (const line of proseLines(mdx)) {
      for (const match of line.replace(/`[^`]*`/g, "").matchAll(LINK)) {
        const target = match.groups.target ?? match.groups.href;
        const hash = target.indexOf("#");
        if (hash < 0) continue;
        const targetPath = target.slice(0, hash);
        if (targetPath && !targetPath.startsWith("/docs")) continue;
        const targetRoute = (targetPath || route).replace(/\/$/, "");
        const anchor = decodeURIComponent(target.slice(hash + 1));
        const known = ids.get(targetRoute);
        if (!known) {
          broken.push({ page: route, target, reason: "no such page" });
        } else if (!known.has(anchor)) {
          broken.push({ page: route, target, reason: "no such heading" });
        }
      }
    }
  }
  return broken;
}

/** The route of a page under `content/docs`, such as `/docs/packages/install` for `packages/install.mdx`. */
export function routeOf(relativePath) {
  const withoutExtension = relativePath
    .replace(/\.mdx$/, "")
    .split(path.sep)
    .join("/");
  const route =
    withoutExtension === "index"
      ? ""
      : withoutExtension.replace(/\/index$/, "");
  return route ? `/docs/${route}` : "/docs";
}

function collectPages(dir, pages = new Map()) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectPages(fullPath, pages);
    } else if (entry.isFile() && entry.name.endsWith(".mdx")) {
      pages.set(
        routeOf(path.relative(DOCS_DIR, fullPath)),
        readFileSync(fullPath, "utf8"),
      );
    }
  }
  return pages;
}

function main() {
  const pages = collectPages(DOCS_DIR);
  const broken = brokenAnchorLinks(pages);
  if (broken.length > 0) {
    for (const { page, target, reason } of broken) {
      console.error(`${page}: ${target} (${reason})`);
    }
    console.error(
      `Anchor check failed: ${broken.length} broken anchor link(s).`,
    );
    process.exit(1);
  }
  console.log(`Anchor check passed for ${pages.size} docs pages.`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
