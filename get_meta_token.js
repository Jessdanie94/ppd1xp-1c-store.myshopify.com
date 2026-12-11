import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const APP_ID = process.env.META_APP_ID || process.argv[2] || '';
const APP_SECRET = process.env.META_APP_SECRET || process.argv[3] || '';
const SHORT_USER_TOKEN = process.env.META_SHORT_TOKEN || process.argv[4] || '';
const TARGET_PAGE_ID = process.env.META_PAGE_ID || '1072330639305102';
const ENV_FILE = path.join(os.homedir(), 'social_autopost.env');

if (!APP_ID || !APP_SECRET || !SHORT_USER_TOKEN) {
  console.error('Usage: node get_meta_token.js <META_APP_ID> <META_APP_SECRET> <SHORT_USER_TOKEN>');
  process.exit(1);
}

async function run() {
  // 1. Exchange short-lived user token for 60-day long-lived user token
  const exchangeUrl = new URL('https://graph.facebook.com/v26.0/oauth/access_token');
  exchangeUrl.searchParams.set('grant_type', 'fb_exchange_token');
  exchangeUrl.searchParams.set('client_id', APP_ID);
  exchangeUrl.searchParams.set('client_secret', APP_SECRET);
  exchangeUrl.searchParams.set('fb_exchange_token', SHORT_USER_TOKEN);

  const exRes = await fetch(exchangeUrl);
  const exData = await exRes.json();
  if (!exRes.ok || exData.error) {
    throw new Error(`Token exchange failed: ${exData.error?.message || JSON.stringify(exData)}`);
  }

  // 2. Pull permanent Page Access Token + linked Instagram Business User ID
  const pagesUrl = `https://graph.facebook.com/v26.0/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${encodeURIComponent(exData.access_token)}`;
  const pagesRes = await fetch(pagesUrl);
  const pagesData = await pagesRes.json();
  if (!pagesRes.ok || pagesData.error) {
    throw new Error(`Failed fetching Pages: ${pagesData.error?.message || JSON.stringify(pagesData)}`);
  }

  const page = (pagesData.data || []).find((p) => p.id === TARGET_PAGE_ID) || pagesData.data?.[0];
  if (!page || !page.access_token) {
    throw new Error(`No matching Page found. Returned: ${JSON.stringify(pagesData.data || [])}`);
  }

  const igId = page.instagram_business_account?.id || '';

  // 3. Overwrite old META_ lines in ~/social_autopost.env with live credentials
  let existing = '';
  try {
    existing = fs.readFileSync(ENV_FILE, 'utf8');
  } catch {}

  const cleaned = existing
    .split('\n')
    .filter((line) => !/^META_(PAGE_ID|IG_USER_ID|ACCESS_TOKEN)=/.test(line.trim()))
    .filter(Boolean)
    .join('\n');

  const updated =
    [
      cleaned,
      `META_PAGE_ID="${page.id}"`,
      `META_IG_USER_ID="${igId}"`,
      `META_ACCESS_TOKEN="${page.access_token}"`,
    ]
      .filter(Boolean)
      .join('\n') + '\n';

  fs.writeFileSync(ENV_FILE, updated, { mode: 0o600 });
  console.log(`✓ Page: "${page.name}" (${page.id})`);
  console.log(`✓ Instagram Business ID: ${igId || '(not linked)'}`);
  console.log(`✓ Saved permanent EAA token to ${ENV_FILE}`);
}

run().catch((err) => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
