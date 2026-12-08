<<<<<<< HEAD
const fs = require("fs");
const path = require("path");

// Load local ~/social_autopost.env if present (for Termux testing)
=======
import fs from "fs";
import path from "path";

>>>>>>> 165ada5 (Use ES module imports)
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

<<<<<<< HEAD
const STORE_RSS_URL =
  process.env.STORE_RSS_URL || "https://wonderfulgemspoint.shop/collections/all.atom";
=======
const STORE_RSS_URL = process.env.STORE_RSS_URL || "https://wonderfulgemspoint.shop/collections/all.atom";
>>>>>>> 165ada5 (Use ES module imports)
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
<<<<<<< HEAD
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
=======
    if (fs.existsSync(HISTORY_FILE)) return JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
  } catch (err) {
    console.warn("Could not read history file:", err.message);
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
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function parseAtomFeed(xml) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const idMatch = block.match(/<id>([\s\S]*?)<\/id>/i);
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) || block.match(/<link[^>]*href=["']([^"']+)["']/i);
    const summaryMatch = block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) || block.match(/<content[^>]*>([\s\S]*?)<\/content>/i);
    const imgMatch = block.match(/<media:thumbnail[^>]*url=["']([^"']+)["']/i) || block.match(/<img[^>]*src=["']([^"']+)["']/i);

    let imageUrl = imgMatch ? imgMatch[1] : "";
    if (imageUrl.startsWith("//")) imageUrl = `https:${imageUrl}`;

    let productUrl = linkMatch ? linkMatch[1] : "https://wonderfulgemspoint.shop";
    productUrl = productUrl.replace(/https?:\/\/[^/]+\.myshopify\.com/i, "https://wonderfulgemspoint.shop");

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
  const prompt = `Write an engaging social media caption for ${product.title} (${product.url}) from Wonderful Gems Point. Details: ${product.description || "Trending item available now."} Keep under 220 chars before hashtags, include CTA to ${product.url}, end with 4 hashtags. Output ONLY the caption.`;

  if (OPENAI_API_KEY) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_API_KEY}` },
        body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: prompt }], max_tokens: 180 }),
      });
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (text) return text;
    } catch (e) { console.warn("OpenAI fallback:", e.message); }
  }

  if (ANTHROPIC_API_KEY) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: "claude-3-5-haiku-latest", max_tokens: 180, messages: [{ role: "user", content: prompt }] }),
      });
      const data = await res.json();
      const text = data?.content?.[0]?.text?.trim();
      if (text) return text;
    } catch (e) { console.warn("Anthropic fallback:", e.message); }
  }

  return `✨ New Arrival: ${product.title}\n\nShop now at ${product.url}\n\n#WonderfulGemsPoint #TrendingFinds #ShopOnline #MustHave`;
}

async function main() {
  console.log(`Fetching store feed: ${STORE_RSS_URL}`);
  const feedRes = await fetch(STORE_RSS_URL, { headers: { "User-Agent": "WonderfulGemsPoint-AutoPublisher/2.0" } });
  if (!feedRes.ok) throw new Error(`Failed to fetch RSS feed (${feedRes.status})`);

  const products = parseAtomFeed(await feedRes.text());
  if (!products.length) return console.log("No products found in RSS feed.");

  const history = loadHistory();
  let target = products.find((p) => !history.postedIds.includes(p.id));
  if (!target) { history.postedIds = []; target = products[0]; }

  console.log(`Selected: "${target.title}" (${target.url})`);
  const caption = await generateSocialCopy(target);
  console.log("Caption:\n", caption);

  let anyPublished = false;

  if (META_PAGE_ID && META_ACCESS_TOKEN) {
    try {
      const ptRes = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/${META_PAGE_ID}?fields=access_token&access_token=${encodeURIComponent(META_ACCESS_TOKEN)}`);
      const ptData = await ptRes.json();
      if (!ptData.access_token) throw new Error(JSON.stringify(ptData));
      const endpoint = target.imageUrl ? `https://graph.facebook.com/${META_GRAPH_VERSION}/${META_PAGE_ID}/photos` : `https://graph.facebook.com/${META_GRAPH_VERSION}/${META_PAGE_ID}/feed`;
      const payload = target.imageUrl ? { url: target.imageUrl, caption: `${caption}\n\nShop here: ${target.url}`, access_token: ptData.access_token } : { message: caption, link: target.url, access_token: ptData.access_token };
      const fbRes = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const fbData = await fbRes.json();
      if (!fbRes.ok || fbData.error) throw new Error(JSON.stringify(fbData));
      console.log("[Facebook] Published:", fbData.id || fbData.post_id);
      anyPublished = true;
    } catch (e) { console.error("[Facebook] Error:", e.message); }
  } else { console.log("[Facebook] Waiting on Meta credentials."); }

  if (META_IG_USER_ID && META_ACCESS_TOKEN && target.imageUrl) {
    try {
      const cRes = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/${META_IG_USER_ID}/media`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image_url: target.imageUrl, caption, access_token: META_ACCESS_TOKEN }) });
      const cData = await cRes.json();
      if (!cData.id) throw new Error(JSON.stringify(cData));
      await new Promise((r) => setTimeout(r, 4000));
      const pRes = await fetch(`https://graph.facebook.com/${META_GRAPH_VERSION}/${META_IG_USER_ID}/media_publish`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ creation_id: cData.id, access_token: META_ACCESS_TOKEN }) });
      const pData = await pRes.json();
      if (!pData.id) throw new Error(JSON.stringify(pData));
      console.log("[Instagram] Published:", pData.id);
      anyPublished = true;
    } catch (e) { console.error("[Instagram] Error:", e.message); }
  } else { console.log("[Instagram] Waiting on Meta credentials."); }

  if (TIKTOK_ACCESS_TOKEN && target.imageUrl) {
    try {
      const ttRes = await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
        method: "POST",
        headers: { Authorization: `Bearer ${TIKTOK_ACCESS_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          post_info: { title: target.title.slice(0, 90), description: caption.slice(0, 2200), privacy_level: "PUBLIC_TO_EVERYONE", auto_add_music: true },
          source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: [target.imageUrl] },
          post_mode: "DIRECT_POST", media_type: "PHOTO",
        }),
      });
      const ttData = await ttRes.json();
      if (ttRes.ok && (!ttData.error || ttData.error.code === "ok")) { console.log("[TikTok] Published:", JSON.stringify(ttData)); anyPublished = true; }
      else console.warn("[TikTok] Notice:", JSON.stringify(ttData));
    } catch (e) { console.error("[TikTok] Error:", e.message); }
  } else { console.log("[TikTok] Skipped."); }

  if (anyPublished) { history.postedIds.push(target.id); saveHistory(history); console.log("Saved posted_history.json."); }
  else console.log("Dry-run complete.");
}

main().catch((e) => { console.error("Fatal:", e); process.exit(1); });
>>>>>>> 165ada5 (Use ES module imports)
