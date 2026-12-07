import { assetKey, digest, makeBundle } from './format.mjs';

/** Only reviewed, explicitly synthetic inputs may be published as a Git example. */
export function threeIndustryExample(documents) {
  const at = '2026-12-07T00:00:00.000Z';
  const source = { projectId: 'ai-itrade', enterpriseId: 'example-source', workspaceId: 'example-workspace', actorId: 'example-actor', synthetic: true, apiOrigin: 'http://127.0.0.1:4776', sourceSha: 'cf14729dc0edb2cc92d1c44d894f23d9841a1c48' };
  const records = { marketing: [], trade: [], knowledge: [], catalog: [], archives: [] }, assets = [];
  const common = sourceId => ({ sourceId, sourceRevision: 1, createdAt: at, updatedAt: at, snapshot: { source: 'Reviewed synthetic migration example; no real customer or transaction.' } });
  const names = ['P500 便携储能', 'H30 3C 消费电子充电器', 'F12 汽车零配件座舱滤芯'];
  names.forEach((name, i) => {
    const original = documents.find(d => d.industry === 'sample-industry-' + (i + 1) && d.theme === 'trade-operations'), content = original.content;
    records.marketing.push({ ...common('marketing-' + i), draft: { enterpriseId: source.enterpriseId, product: name, markets: [i === 2 ? '东南亚' : '欧洲'], countries: [i === 2 ? '越南' : '德国'], languages: ['中文', '英语'], goal: '获取潜在客户询盘', outputMode: 'content' }, originalStep: 1 });
    let fileKey = null;
    if (i === 0) {
      const data = Buffer.from(content), asset = { key: '', role: 'trade-original', originalName: '储能合成订单.txt', mimeType: 'text/plain', size: data.length, sha256: digest(data), data: data.toString('base64') };
      asset.key = assetKey(asset); assets.push(asset); fileKey = asset.key;
    }
    records.trade.push({ ...common('trade-' + i), sourceMode: fileKey ? 'file' : 'text', fileKey, draft: { documentType: 'other', text: content, fields: [{ id: 'product', label: '产品', value: name, provenance: 'manual' }] }, originalStep: 1 });
    records.knowledge.push({ ...common('knowledge-' + i), documentCode: 'example-industry-' + i, title: original.title, content, status: i === 2 ? 'inactive' : 'active' });
    records.archives.push({ ...common('archive-' + i), kind: 'business-summary', title: name + '历史资料归档', content: '合成历史快照：' + content, fileKey: null });
  });
  documents.forEach((d, i) => records.catalog.push({ ...common('catalog-' + i), batchId: 'example-batch-' + i, industry: d.industry, theme: d.theme, documentCode: d.documentCode, title: d.title, content: d.content, checksum: digest(d.content) }));
  return makeBundle({ source, records, assets, createdAt: at, completeness: { counts: Object.fromEntries(Object.entries(records).map(([k, v]) => [k, v.length])), archivalOnly: ['Historical reports and execution results are restored as source-labelled knowledge archives; no AI/billing or active publications are recreated.'], notes: ['Synthetic three-industry migration test only; target must be a server-confirmed synthetic enterprise.'] } });
}
