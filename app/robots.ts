import type { MetadataRoute } from "next";

// Search engines and AI crawlers are welcome on the public homepage.
// The local-only studio and APIs are disallowed (they also 404 on the
// public deployment via middleware — belt and braces).
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "cohere-ai",
  "DuckAssistBot",
  "MistralAI-User",
  "YouBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/studio", "/studio/", "/api/"],
      },
      ...AI_CRAWLERS.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: ["/studio", "/studio/", "/api/"],
      })),
    ],
    sitemap: "https://secsheet.ayofe.space/sitemap.xml",
    host: "https://secsheet.ayofe.space",
  };
}
