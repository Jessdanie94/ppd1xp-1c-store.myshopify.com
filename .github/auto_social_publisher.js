import fs from 'fs';
import os from 'os';
import path from 'path';

// Load env vars from ~/social_autopost.env
if (fs.existsSync(path.join(os.homedir(), path.join(os.homedir(), 'social_autopost.env')))) {
  for (const line of fs.readFileSync(path.join(os.homedir(), path.join(os.homedir(), 'social_autopost.env')), 'utf8').split('\n')) {
    const [k, ...v] = line.split('=');
    if (k && v.length) process.env[k.trim()] = v.join('=').trim();
  }
}

const tiktokTokens = fs.existsSync('tiktok_tokens.json')
  ? JSON.parse(fs.readFileSync('tiktok_tokens.json', 'utf8'))
  : {};
const TIKTOK_TOKEN = process.env.TIKTOK_ACCESS_TOKEN || tiktokTokens.access_token;

// 1. Fetch & parse RSS items from the past 24 hours
async function fetchRecentProducts(rssUrl) {
  const xml = await (await fetch(rssUrl)).text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;

  return items
    .map((block) => {
      const getTag = (tag) =>
        (block.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i'))?.[1] || '').trim();
      return {
        title: getTag('title'),
        link: getTag('link'),
        description: getTag('description').replace(/<[^>]+>/g, '').slice(0, 400),
        pubDate: getTag('pubDate'),
        image:
          block.match(/<enclosure[^>]+url="([^"]+)"/i)?.[1] ||
          block.match(/<media:content[^>]+url="([^"]+)"/i)?.[1] ||
          ''
      };
    })
    .filter((p) => !p.pubDate || new Date(p.pubDate).getTime() >= cutoff);
}

// 2. Generate post copy using OpenAI + Claude
async function generateCopy(product) {
  const prompt = `Write an engaging, high-converting social media post (under 220 characters + 4 hashtags) for this new store product:\nTitle: ${product.title}\nDetails: ${product.description}\nLink: ${product.link}`;

  const [openaiRes, claudeRes] = await Promise.all([
    fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }]
      })
    }).then((r) => r.json()),

    fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-latest',
        max_tokens: 250,
        messages: [{ role: 'user', content: prompt }]
      })
    }).then((r) => r.json())
  ]);

  return {
    openaiCopy: openaiRes?.choices?.[0]?.message?.content?.trim() || '',
    claudeCopy: claudeRes?.content?.[0]?.text?.trim() || ''
  };
}

// 3. Publish to Facebook Page, Instagram Business, and TikTok
async function publishAll(product, caption) {
  const results = {};

  // Facebook Page Post
  if (process.env.META_PAGE_ID && process.env.META_ACCESS_TOKEN) {
    const fbRes = await fetch(`https://graph.facebook.com/v21.0/${process.env.META_PAGE_ID}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `${caption}\n\nShop now: ${product.link}`,
        link: product.link,
        access_token: process.env.META_ACCESS_TOKEN
      })
    });
    results.facebook = await fbRes.json();
  }

  // Instagram Photo Post (requires public image URL in RSS)
  if (process.env.META_IG_USER_ID && process.env.META_ACCESS_TOKEN && product.image) {
    const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${process.env.META_IG_USER_ID}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_url: product.image,
        caption,
        access_token: process.env.META_ACCESS_TOKEN
      })
    }).then((r) => r.json());

    if (mediaRes.id) {
      const pubRes = await fetch(`https://graph.facebook.com/v21.0/${process.env.META_IG_USER_ID}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creation_id: mediaRes.id,
          access_token: process.env.META_ACCESS_TOKEN
        })
      });
      results.instagram = await pubRes.json();
    }
  }

  // TikTok Photo Post (Content Posting API - Direct Post)
  if (TIKTOK_TOKEN && product.image) {
    const ttRes = await fetch('https://open.tiktokapis.com/v2/post/publish/content/init/', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TIKTOK_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        post_info: {
          title: product.title.slice(0, 90),
          description: caption,
          privacy_level: 'PUBLIC_TO_EVERYONE'
        },
        source_info: {
          source: 'PULL_FROM_URL',
          photo_cover_index: 0,
          photo_images: [product.image]
        },
        post_mode: 'DIRECT_POST',
        media_type: 'PHOTO'
      })
    });
    results.tiktok = await ttRes.json();
  }

  return results;
}

(async () => {
  if (!process.env.STORE_RSS_URL) {
    console.error('Missing STORE_RSS_URL in ~/social_autopost.env');
    process.exit(1);
  }
  const products = await fetchRecentProducts(process.env.STORE_RSS_URL);
  console.log(`Found ${products.length} new product(s) from the past 24h.`);

  for (const product of products) {
    console.log(`\nProcessing: ${product.title}`);
    const { openaiCopy, claudeCopy } = await generateCopy(product);
    console.log('--- OpenAI Draft ---\n', openaiCopy);
    console.log('--- Claude Draft ---\n', claudeCopy);

    // Uses Claude copy for IG/TikTok and OpenAI copy for Facebook (or swap as preferred)
    const fbCaption = openaiCopy || claudeCopy;
    const socialCaption = claudeCopy || openaiCopy;
    const status = await publishAll(product, socialCaption);
    console.log('Publish Results:', JSON.stringify(status, null, 2));
  }
})();
