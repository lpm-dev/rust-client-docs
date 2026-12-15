import { createMDX } from "fumadocs-mdx/next";
import { PHASE_PRODUCTION_SERVER } from "next/constants.js";

// Captured when `next build` evaluates this config. The value is then inlined
// into `process.env.BUILD_TIME` everywhere it's read (sitemap, etc.). If
// BUILD_TIME is already set in the environment (e.g. by CI), prefer that.
const RESOLVED_BUILD_TIME = process.env.BUILD_TIME || new Date().toISOString();

// Latest published CLI version, for the SoftwareApplication JSON-LD. An
// explicit LPM_CLI_VERSION env var wins; otherwise production builds ask the
// GitHub releases API (`next dev` never waits on the network). Resolves to ""
// on any failure, which makes the schema omit softwareVersion.
async function resolveCliVersion() {
  if (process.env.LPM_CLI_VERSION) return process.env.LPM_CLI_VERSION;
  if (process.env.NODE_ENV !== "production") return "";

  try {
    const response = await fetch(
      "https://api.github.com/repos/lpm-dev/rust-client/releases/latest",
      {
        headers: { accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) return "";
    const release = await response.json();
    const tag = typeof release.tag_name === "string" ? release.tag_name : "";
    return tag.replace(/^v/, "");
  } catch {
    return "";
  }
}

const ONE_DAY_SECONDS = 60 * 60 * 24;
const HTML_CACHE_CONTROL = `public, max-age=0, s-maxage=${ONE_DAY_SECONDS}, stale-while-revalidate=${ONE_DAY_SECONDS}`;
// Cloudflare adds its Web Analytics beacon, from static.cloudflareinsights.com,
// to every HTML page of the zone; no code here loads it. It reports to the
// page's own /cdn-cgi/rum, so connect-src needs no other host.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "connect-src 'self' https://*.posthog.com wss://*.posthog.com",
  "font-src 'self' data:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "img-src 'self' data: blob: https:",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
].join("; ");
const SECURITY_RESPONSE_HEADERS = [
  {
    key: "Content-Security-Policy-Report-Only",
    value: CONTENT_SECURITY_POLICY,
  },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), microphone=()",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
];
const HTML_RESPONSE_HEADERS = [
  {
    key: "Cache-Control",
    value: HTML_CACHE_CONTROL,
  },
];
const NON_INDEXABLE_API_PATHS = [
  "/api/v1/search",
  "/api/search",
  "/openapi.json",
];
// Next's own trailing-slash redirect, minus the PostHog proxy at /a. PostHog
// sends events and flag requests to slash-terminated paths such as
// /a/i/v0/e/, and a redirect there doubles each request and leaves the
// event to depend on the browser resending its body.
const TRAILING_SLASH_REDIRECT = {
  source: "/:path((?!a(?:/|$)).+)/",
  destination: "/:path",
  permanent: true,
};
const INSTALLER_URL =
  "https://raw.githubusercontent.com/lpm-dev/rust-client/main/install.sh";
const INSTALLER_REDIRECTS = ["/install", "/install.sh"].map((source) => ({
  source,
  destination: INSTALLER_URL,
  permanent: false,
}));
const LEGACY_DOCS_REDIRECTS = [
  ["/docs/packages/ci", "/docs/packages/install"],
  ["/docs/reference/lockb-format", "/docs/reference/lockfile-format"],
  ["/docs/packages/free-distribution", "/docs/packages/package-distribution"],
  ["/docs/configuration/config-toml", "/docs/reference/config-toml"],
  ["/docs/infra/dependency-graph", "/docs/packages/dependency-graph"],
  ["/docs/infra/graph", "/docs/packages/graph"],
  ["/docs/reference/authentication", "/docs/infra/authentication"],
  ["/docs/reference/completions", "/docs/dev/completions"],
  ["/docs/reference/config", "/docs/infra/config"],
  ["/docs/reference/init", "/docs/packages/init"],
  ["/docs/reference/security", "/docs/infra/security"],
  ["/docs/reference/self-update", "/docs/infra/self-update"],
];

/** @type {import('next').NextConfig} */
const config = {
  compress: false,
  poweredByHeader: false,
  reactStrictMode: true,
  skipTrailingSlashRedirect: true,
  // The extensions Fumadocs sets, so the server phase, which skips it, agrees.
  pageExtensions: ["mdx", "md", "jsx", "js", "tsx", "ts"],
  async redirects() {
    return [
      TRAILING_SLASH_REDIRECT,
      ...INSTALLER_REDIRECTS,
      ...LEGACY_DOCS_REDIRECTS.flatMap(([source, destination]) => [
        { source, destination, permanent: true },
        {
          source: `${source}.mdx`,
          destination: `${destination}.mdx`,
          permanent: true,
        },
      ]),
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_RESPONSE_HEADERS,
      },
      {
        source: "/",
        headers: HTML_RESPONSE_HEADERS,
      },
      {
        source: "/docs",
        headers: HTML_RESPONSE_HEADERS,
      },
      {
        source: "/docs/:path*",
        headers: HTML_RESPONSE_HEADERS,
      },
      ...NON_INDEXABLE_API_PATHS.map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      })),
      {
        source: "/schemas/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=300, stale-while-revalidate=86400",
          },
          {
            key: "Content-Type",
            value: "application/schema+json; charset=utf-8",
          },
          { key: "X-Robots-Tag", value: "noindex" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
    ];
  },
  async rewrites() {
    // PostHog reverse-proxy. Routes `/a/*` from the docs origin to the
    // configured PostHog ingest host so ad blockers don't drop our events.
    // The asset host is derived from the ingest host:
    //   eu.i.posthog.com -> eu-assets.i.posthog.com
    //   us.i.posthog.com -> us-assets.i.posthog.com
    const posthogHost =
      process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com";
    const posthogAssetHost = posthogHost.replace(
      /\/\/(\w+)\.i\.posthog/,
      "//$1-assets.i.posthog",
    );

    return [
      {
        source: "/a/static/:path*",
        destination: `${posthogAssetHost}/static/:path*`,
      },
      {
        source: "/a/:path*",
        destination: `${posthogHost}/:path*`,
      },
    ];
  },
};

/**
 * The custom server loads this file again when it starts. Only `next build`
 * and `next dev` compile the docs and fix values into the bundles, so the
 * server phase skips Fumadocs, whose generator writes files the server user
 * can't, and the GitHub release lookup.
 *
 * @param {string} phase
 * @param {{ defaultConfig: object }} context
 * @returns {Promise<import("next").NextConfig>}
 */
export default async function nextConfig(phase, context) {
  if (phase === PHASE_PRODUCTION_SERVER) return config;

  const withMDX = createMDX();
  const baseConfig = withMDX({
    ...config,
    env: {
      BUILD_TIME: RESOLVED_BUILD_TIME,
      LPM_CLI_VERSION: await resolveCliVersion(),
    },
  });
  if (
    !process.env.POSTHOG_PERSONAL_API_KEY ||
    !process.env.POSTHOG_PROJECT_ID
  ) {
    return baseConfig;
  }
  const { withPostHogConfig } = await import("@posthog/nextjs-config");
  // withPostHogConfig returns a config function for Next to call, and this
  // function has to give Next the config itself.
  return withPostHogConfig(baseConfig, {
    personalApiKey: process.env.POSTHOG_PERSONAL_API_KEY,
    projectId: process.env.POSTHOG_PROJECT_ID,
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://eu.i.posthog.com",
  })(phase, context);
}
