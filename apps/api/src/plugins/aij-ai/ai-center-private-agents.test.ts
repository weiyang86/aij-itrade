import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertPrivateAiSnapshot, privateAiAgentCodes, privateAiSnapshotDigest } from './ai-center-private-agents';

test('private business agents are selected only by exact server-owned codes', () => {
    const codes = privateAiAgentCodes('["itrade-marketing-copy-v1"]');
    assert.ok(codes.includes('itrade-marketing-copy-v1'));
    assert.equal(codes.includes('itrade-marketing-copy-v10'), false);
    assert.deepEqual(privateAiAgentCodes(undefined), []);
    assert.deepEqual(privateAiAgentCodes('[]'), []);
});
test('malformed explicit private routing fails closed rather than publishing business output', () => {
    for (const raw of ['', 'null', '{}', '[1]', '["x"]', '["a-b","a-b"]', '["../private"]'])
        assert.throws(() => privateAiAgentCodes(raw), /AI private routing configuration is invalid/);
});
test('private admission accepts only the frozen prompt, provider and price snapshot', () => {
    const code = 'itrade-marketing-copy-v1', codes = JSON.stringify([code]);
    const snapshot = { agent: { code, instructions: 'frozen prompt' }, model: { inputNanosPerMillion: '2000000000' }, provider: { baseUrl: 'https://api.deepseek.com/v1' }, skills: [] };
    const hashes = JSON.stringify({ [code]: privateAiSnapshotDigest(snapshot) });
    assert.doesNotThrow(() => assertPrivateAiSnapshot(codes, hashes, code, snapshot));
    const reordered = { skills: [], provider: { baseUrl: 'https://api.deepseek.com/v1' }, model: { inputNanosPerMillion: '2000000000' }, agent: { instructions: 'frozen prompt', code } };
    assert.doesNotThrow(() => assertPrivateAiSnapshot(codes, hashes, code, reordered), 'JSONB key order must not change the approved contract');
    assert.throws(() => assertPrivateAiSnapshot(codes, hashes, code, { ...snapshot, agent: { code, instructions: 'changed prompt' } }), /contract changed/);
    assert.throws(() => assertPrivateAiSnapshot(codes, hashes, code, { ...snapshot, model: { inputNanosPerMillion: '1' } }), /contract changed/);
    assert.throws(() => assertPrivateAiSnapshot(codes, undefined, code, snapshot), /contract changed/);
    assert.doesNotThrow(() => assertPrivateAiSnapshot(undefined, undefined, 'public-agent', snapshot));
});
