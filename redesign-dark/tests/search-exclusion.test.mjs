import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const robotsTags = html => html.match(/<meta[^>]+name="robots"[^>]*>/g) || [];

test('initial HTML carries one noindex tag outside the per-page metadata slot', () => {
  for (const file of ['index.html', 'public/404.html']) {
    const tags = robotsTags(read(file));
    assert.equal(tags.length, 1, file);
    assert.match(tags[0], /content="noindex, nofollow, noimageindex"/);
  }
  const html = read('index.html');
  assert.ok(html.indexOf('name="robots"') < html.indexOf('<!-- page-metadata:start -->'));
  assert.ok(!html.includes('application/ld+json'));
});

test('no application code changes the robots tag after load', () => {
  const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter(file => /\.tsx?$/.test(file));
  assert.ok(files.length > 0);
  for (const file of files) assert.doesNotMatch(read(`src/${file}`), /name=["']robots["']|index, follow/, file);
});

test('robots.txt lets search engines read noindex and blocks only AI crawlers', () => {
  const groups = read('public/robots.txt').replace(/#.*/g, '').trim().split(/\n\s*\n/).map(group => ({
    agents: [...group.matchAll(/^User-agent: *(.+)$/gim)].map(match => match[1].trim().toLowerCase()),
    blocked: /^Disallow: *\/ *$/im.test(group),
    disallows: (group.match(/^Disallow:/gim) || []).length,
  }));
  const general = groups.find(group => group.agents.includes('*'));
  assert.equal(general.disallows, 0);
  const blocked = groups.filter(group => group.blocked).flatMap(group => group.agents);
  for (const bot of ['gptbot', 'oai-searchbot', 'claudebot', 'claude-searchbot', 'perplexitybot', 'google-extended', 'ccbot',
    'applebot-extended', 'amazonbot', 'amzn-searchbot', 'bytespider', 'meta-externalagent']) assert.ok(blocked.includes(bot), bot);
  for (const bot of ['googlebot', 'bingbot', 'yeti', 'chatgpt-user', 'claude-user', 'perplexity-user', 'facebookexternalhit']) {
    assert.ok(!blocked.includes(bot), bot);
  }
  assert.doesNotMatch(read('public/robots.txt'), /^Sitemap:/im);
  assert.ok(!existsSync(new URL('../public/sitemap.xml', import.meta.url)));
});
