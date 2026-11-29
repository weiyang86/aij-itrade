// Synthetic inputs only. ISO labels are documentation; the original API stores Chinese labels.
export const promptVersion = 'itrade-marketing-copy/v1';
export const samples = Object.freeze([
  { code: 'zh-CN', language: '中文', country: '新加坡', product: '合成样例可重复使用收纳盒' },
  { code: 'en', language: '英语', country: '新加坡', product: 'Synthetic reusable storage box' },
  { code: 'id', language: '印尼语', country: '印度尼西亚', product: 'Kotak penyimpanan pakai ulang sintetis' },
  { code: 'th', language: '泰语', country: '泰国', product: 'กล่องเก็บของใช้ซ้ำตัวอย่างสังเคราะห์' },
  { code: 'vi', language: '越南语', country: '越南', product: 'Hộp đựng tái sử dụng mẫu tổng hợp' },
].map(Object.freeze));

export function draftFor(sample, enterpriseId, session) {
  return { enterpriseId, product: `${sample.product} [${session}-${sample.code}]`, markets: ['东南亚'],
    countries: [sample.country], languages: [sample.language], goal: '获取潜在客户询盘' };
}

export function plan() {
  return { status: 'PLAN_ONLY', privateConfigurationRead: false, networkRequests: 0, modelRequests: 0,
    originalStorageLanguageIdentifiers: '中文字符串；code仅为验收对照', samples,
    chain: ['POST marketing-tasks (persisted step 4)', 'GET task + source versions',
      'original B12 model plan admission before POST marketing-generation', 'bounded GET / refresh with bound Run',
      'STOP for human review of actual text', 'PATCH result with explicit human edit',
      'GET detail + list + refresh', 'GET selected result version export'],
    limits: { sequential: true, newRequests: 8, outputTokens: 1500, budgetOwner: 'original B12 plan and AI reservation ledger' },
    remaining: ['root real execution', 'human language judgment (no professional translation claim)', 'relogin', 'native 1440/390'] };
}
