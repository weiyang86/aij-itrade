import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);

/** Test-only source loading. Explicit roots allow pre-integration checks; no runtime sibling imports. */
export function loadSources({ sourceRoot = process.cwd(), adminSourceRoot = sourceRoot, businessSourceRoot = sourceRoot } = {}) {
  const at = (root, path) => resolve(root, path);
  const admin = at(adminSourceRoot, 'apps/api/src/plugins/ai-itrade/admin-access-review');
  const business = at(businessSourceRoot, 'apps/web/app/ai-itrade/_components/business-review-center');
  for (const path of [at(sourceRoot, 'packages/sdk/src/index.ts'), admin + '/projector.ts', business + '/model.ts']) {
    assert.ok(existsSync(path), 'B16_SOURCE_NOT_INTEGRATED: ' + path);
  }
  require('ts-node').register({ skipProject: true, transpileOnly: true, experimentalResolver: true,
    compilerOptions: { target: 'ES2022', module: 'commonjs', moduleResolution: 'node', experimentalDecorators: true,
      emitDecoratorMetadata: true, esModuleInterop: true, jsx: 'react-jsx' },
    moduleTypes: { '**/packages/**/*.ts': 'cjs' } });
  require('reflect-metadata');
  // Workspace packages have build-only exports. Resolve their actual source in this test process.
  const Module = require('node:module'), originalResolve = Module._resolveFilename;
  Module._resolveFilename = function (name, ...args) {
    return name === '@aij/contracts' ? at(sourceRoot, 'packages/contracts/src/index.ts') : originalResolve.call(this, name, ...args);
  };
  try {
    const api = at(sourceRoot, 'apps/api/src/plugins/ai-itrade');
    return {
      envelope: require(at(sourceRoot, 'packages/contracts/src/index.ts')),
      sdk: require(at(sourceRoot, 'packages/sdk/src/index.ts')),
      adminDto: require(admin + '/dto.ts'), adminProjector: require(admin + '/projector.ts'),
      campaign: require(api + '/campaign-review/campaign-review.service.ts'),
      campaignDto: require(api + '/campaign-review/campaign-review.dto.ts'),
      knowledge: require(api + '/knowledge-sharing/knowledge-sharing.service.ts'),
      knowledgeDto: require(api + '/knowledge-sharing/knowledge-sharing.dto.ts'),
      consumer: require(business + '/model.ts'), consumerApi: require(business + '/api.ts'),
      controller: require(business + '/state.ts'),
      Fence: require(at(businessSourceRoot, 'apps/web/app/ai-itrade/_host/side-effect-fence.ts')).SideEffectFence,
    };
  } finally { Module._resolveFilename = originalResolve; }
}
