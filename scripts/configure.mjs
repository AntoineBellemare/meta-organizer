// Fills a deployment's own settings into wrangler.jsonc, whose tracked values are examples for
// local development. The deploy workflow runs it with the repository's Actions variables.
//
//   node scripts/configure.mjs              fill wrangler.jsonc in place (CI only)
//   node scripts/configure.mjs --out FILE   write the filled config to FILE instead
//   node scripts/configure.mjs --check      fail while wrangler.jsonc still holds the examples
//
// Settings, read from the environment:
//   ORGANIZER_DOMAIN     hostname of the app, such as organizer.example.com (required)
//   D1_DATABASE_ID       id printed by `wrangler d1 create` (required)
//   ACCESS_TEAM_DOMAIN   Access team domain, such as yourteam.cloudflareaccess.com (required)
//   ACCESS_AUD           Application Audience tag of the Access application (required)
//   MAIL_FROM            sender address on a domain with Email Routing (required)
//   KV_NAMESPACE_ID      id of the connector's KV namespace (optional, created by the first deploy)
//   ACCESS_CLIENT_ID     Client ID of the connector's Access for SaaS application (optional)

import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../wrangler.jsonc', import.meta.url);
const EXAMPLE_DB = '00000000-0000-0000-0000-000000000000';
const EXAMPLE_DOMAIN = 'organizer.example.com';

/** Removes comments and trailing commas from JSONC, leaving string contents alone. */
function parseJsonc(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (ch === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) + 1;
    } else out += ch;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

const config = parseJsonc(readFileSync(FILE, 'utf8'));
const args = process.argv.slice(2);

if (args.includes('--check')) {
  const db = config.d1_databases?.[0]?.database_id;
  const domain = config.routes?.[0]?.pattern;
  if (db === EXAMPLE_DB || domain === EXAMPLE_DOMAIN) {
    console.error(
      'wrangler.jsonc still holds the example settings, so this would deploy them over the live app.\n' +
        'Deploys run on GitHub Actions: push to main, or run the Deploy workflow from the Actions tab.',
    );
    process.exit(1);
  }
  process.exit(0);
}

const env = (name) => (process.env[name] ?? '').trim();
const required = ['ORGANIZER_DOMAIN', 'D1_DATABASE_ID', 'ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'MAIL_FROM'];
const missing = required.filter((name) => !env(name));
if (missing.length) {
  console.error(`Missing settings: ${missing.join(', ')}. Add them as Actions variables (README > Deploy your own).`);
  process.exit(1);
}

const domain = env('ORGANIZER_DOMAIN').replace(/^https?:\/\//, '').replace(/\/+$/, '');
config.routes = [{ pattern: domain, custom_domain: true }];
config.d1_databases[0].database_id = env('D1_DATABASE_ID');
if (env('KV_NAMESPACE_ID')) config.kv_namespaces[0].id = env('KV_NAMESPACE_ID');
config.vars = {
  ...config.vars,
  APP_URL: `https://${domain}`,
  ACCESS_TEAM_DOMAIN: env('ACCESS_TEAM_DOMAIN'),
  ACCESS_AUD: env('ACCESS_AUD'),
  ACCESS_CLIENT_ID: env('ACCESS_CLIENT_ID'),
  MAIL_FROM: env('MAIL_FROM'),
};

const outIndex = args.indexOf('--out');
if (outIndex === -1 && process.env.CI !== 'true') {
  console.error('Filling wrangler.jsonc in place happens only on CI. Pass --out FILE to preview the result.');
  process.exit(1);
}
const target = outIndex === -1 ? FILE : args[outIndex + 1];
writeFileSync(target, JSON.stringify(config, null, 2) + '\n');
console.log(`Filled the settings for ${domain}.`);
