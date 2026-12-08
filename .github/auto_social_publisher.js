const fs = require("fs");
const path = require("path");

// Load local ~/social_autopost.env if present (for Termux testing)
const envPath = path.join(process.env.HOME || "", "social_autopost.env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

const STORE_RSS_URL =
  process.env.STORE_RSS_URL || "https://wonderfulgemspoint.shop/collections/all.atom";
const META_GRAPH_VERSION = "v26.0";
const META_PAGE_ID = process.env.META_PAGE_ID || "";
const META_IG_USER_ID = process.env.META_IG_USER_ID || "";
const META_ACCESS_TOKEN = process.env.META_ACCESS_TOKEN || "";
const TIKTOK_ACCESS_TOKEN = process.env.TIKTOK_ACCESS_TOKEN || "";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";

const HISTORY_DIR = path.join(process.cwd(), "data");
const HISTORY_FILE = path.join(HISTORY_DIR, "posted_history.json");

function loadHistory() {
  try {
    if (fs.existsSync(HISTORY_FILE)) {
      return JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
    }
  } catch (err) {
    console.warn("Could not read history file, starting fresh:", err.message);
  }
  return { postedIds: [] };
}

function saveHistory(history) {
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
}

function decodeHtml(str = "") {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseAtomFeed(xml) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;

  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const idMatch = block.match(/<id>([\s\S]*?)<\/id>/i);
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch =
      block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) ||
      block.match(/<link[^>]*href=["']([^"']+)["']/i);
    const summaryMatch =
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) ||
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i);
    const imgMatch =
      block.match(/<media:thumbnail[^>]*url=["']([^"']+)["']/i) ||
      block.match(/<img[^>]*src=["']([^"']+)["']/i);

    let imageUrl = imgMatch ? imgMatch[1] : "";
    if (imageUrl.startsWith("//")) imageUrl = `https:${imageUrl}`;

    let productUrl = linkMatch ? linkMatch[1] : "https://wonderfulgemspoint.shop";
    productUrl = productUrl.replace(
      /https?:\/\/[^/]+\.myshopify\.com/i,
      "https://wonderfulgemspoint.shop"
    );

    entries.push({
      id: idMatch ? decodeHtml(idMatch[1]) : productUrl,
      title: titleMatch ? decodeHtml(titleMatch[1]) : "Featured Find at Wonderful Gems Point",
      url: productUrl,
      description: summaryMatch ? decodeHtml(summaryMatch[1]).slice(0, 400) : "",
      imageUrl,
    });
  }
  return entries;
}

async function generateSocialCopy(product) {
  const prompt = `Write a high-converting, engaging social media caption for this product from Wonderful Gems Point (${product.url}).
Product: ${product.title}
Details: ${product.description || "Curated trending item available now."}

Rules:
- Keep it under 220 characters before hashtags so it works cleanly across Instagram, Facebook, and TikTok.
- Include a clear call-to-action to shop at ${product.url}
- End with 4 relevant hashtags.
- Output ONLY the final caption text with no quotes or preamble.`;

  if (OPENAI_API_KEY) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 180,
          temperature: 0.7,
        }),
      });
      const data = await res.json();
      const text = data?.choices?.[0]?.message
