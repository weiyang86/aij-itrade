import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** In-process SOURCE loading only. Uses the selected root's existing dependencies; never installs or emits. */
export function loadSources(sourceRoot = process.cwd(), { auditRoot = sourceRoot } = {}) {
  sourceRoot = resolve(sourceRoot);
  auditRoot = resolve(auditRoot);
  const at = p => resolve(sourceRoot, p);
  const api = p => at('apps/api/src/plugins/ai-itrade/' + p);
  const web = p => at('apps/web/app/ai-itrade/_components/' + p);
  for (const file of [api('indexed-knowledge-questions/contract-sample.ts'), api('marketing-plan-generation/contract-sample.ts')]) {
    assert.ok(existsSync(file), 'B21_PRODUCER_SOURCE_NOT_READY');
  }
  const require = createRequire(at('apps/api/package.json'));
  require('ts-node').register({ skipProject: true, transpileOnly: true,
    compilerOptions: { target: 'ES2022', module: 'commonjs', moduleResolution: 'node', experimentalDecorators: true,
      emitDecoratorMetadata: true, esModuleInterop: true, jsx: 'react-jsx' },
    moduleTypes: { [at('packages/**/*.ts')]: 'cjs' } });
  require('reflect-metadata');
  const Module = require('node:module'), original = Module._resolveFilename;
  Module._resolveFilename = function (name, parent, ...rest) {
    if (name === '@aij/contracts') return at('packages/contracts/src/index.ts');
    try { return original.call(this, name, parent, ...rest); }
    catch (error) {
      if (error.code === 'MODULE_NOT_FOUND' && name.startsWith('.') && name.endsWith('.js')
        && [sourceRoot, auditRoot].some(root => parent?.filename?.startsWith(root + '/'))) {
        const typed = resolve(dirname(parent.filename), name.slice(0, -3) + '.ts');
        if (existsSync(typed)) return typed;
      }
      if (name.startsWith('.') || name.startsWith('/') || name.startsWith('node:')) throw error;
      return original.call(this, name, { filename: at('apps/api/package.json'), paths: Module._nodeModulePaths(at('apps/api')) }, ...rest);
    }
  };
  try {
    return {
      sourceRoot, require, api, web,
      indexedProducer: require(api('indexed-knowledge-questions/contract-sample.ts')),
      indexedProjection: require(api('indexed-knowledge-questions/projection.ts')),
      indexedModel: require(web('indexed-knowledge-questions/model.ts')),
      indexedApi: require(web('indexed-knowledge-questions/api.ts')),
      generationProducer: require(api('marketing-plan-generation/contract-sample.ts')),
      generationSerializer: require(api('marketing-plan-generation/serializer.ts')),
      generationModel: require(web('marketing-plan-generation/model.ts')),
      generationApi: require(web('marketing-plan-generation/api.ts')),
      planProducer: require(api('marketing-plan/contract-sample.ts')),
      auditProducer: require(api('enterprise-business-audit/generate-contract-samples.ts')),
      auditSerializer: require(api('enterprise-business-audit/serializer.ts')),
      auditModel: require(at('apps/web/app/components/ai-itrade/enterprise-business-audit/contract.ts')),
      csv: require(api('leads/leads-csv.ts')),
      auditExport: existsSync(resolve(auditRoot, 'apps/api/src/plugins/ai-itrade/enterprise-audit-export/serializer.ts')) ? {
        root: auditRoot,
        producer: require(resolve(auditRoot, 'apps/api/src/plugins/ai-itrade/enterprise-audit-export/generate-contract-samples.ts')),
        serializer: require(resolve(auditRoot, 'apps/api/src/plugins/ai-itrade/enterprise-audit-export/serializer.ts')),
        model: require(resolve(auditRoot, 'apps/web/app/ai-itrade/_components/enterprise-audit-export/model.ts')),
        api: require(resolve(auditRoot, 'apps/web/app/ai-itrade/_components/enterprise-audit-export/api.ts')),
      } : null,
      Fence: require(at('apps/web/app/ai-itrade/_host/side-effect-fence.ts')).SideEffectFence,
      sdk: require(at('packages/sdk/src/index.ts')),
      envelope: require(at('packages/contracts/src/index.ts')),
    };
  } finally { Module._resolveFilename = original; }
}
