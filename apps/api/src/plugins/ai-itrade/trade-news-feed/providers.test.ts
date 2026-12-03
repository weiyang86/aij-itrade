import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseWtoFeed, parseBochaResults, safeNewsUrl } from './providers';
import { defaultNewsSettings, newsSettings } from './contract';
test('actual RSS fields become safe public-source metadata, never HTML or invented publication dates', () => {
  const xml = '<rss><channel><item><title>Trade &amp; market</title><link>https://www.wto.org/english/news_e/a.htm</link><description><![CDATA[<p>Trade update</p>]]></description><pubDate>Tue, 01 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>';
  const a = parseWtoFeed(xml); assert.equal(a.length,1);assert.equal(a[0].title,'Trade & market');assert.equal(a[0].summary,'Trade update');assert.equal(a[0].publishedAt,'2026-12-01T12:00:00.000Z');assert.equal(a[0].publisher,'WTO news');
  assert.equal(parseWtoFeed(xml)[0].id,a[0].id);assert.throws(()=>parseWtoFeed('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]>'+xml));assert.throws(()=>parseWtoFeed('<rss/>'));
});
test('search provider response schema, URL protocols and settings whitelist reject unsafe or false success', () => {
  for(const s of ['file:///tmp/a','javascript:alert(1)','https://127.0.0.1/a','https://user:password@example.com/a'])assert.equal(safeNewsUrl(s),null);
  assert.throws(()=>parseBochaResults({code:401}));
  const a=parseBochaResults({code:200,data:{webPages:{value:[{name:'Trade source',url:'https://example.com/news',summary:'Public excerpt',siteName:'Publisher'}]}}});assert.equal(a[0].publishedAt,null);
  assert.deepEqual(newsSettings(defaultNewsSettings()),defaultNewsSettings());for(const p of [{intervalMinutes:0},{intervalMinutes:1441},{provider:'untrusted'},{secret:'value'}])assert.throws(()=>newsSettings({...defaultNewsSettings(),...p}));
});
