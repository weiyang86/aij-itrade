import { ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';

/** Server-owned routing fence: business results must pass their business owner before projection. */
export function privateAiAgentCodes(raw: string | undefined): readonly string[] {
    if (raw === undefined) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed) || parsed.length > 100 || new Set(parsed).size !== parsed.length ||
            parsed.some(code => typeof code !== 'string' || !/^[a-z][a-z0-9-]{1,62}$/.test(code))) throw new Error();
        return parsed as string[];
    } catch { throw new ServiceUnavailableException('AI private routing configuration is invalid'); }
}

/** PostgreSQL JSONB reorders object keys. Arrays retain their contractual order. */
export function privateAiSnapshotDigest(snapshot: unknown): string {
    const canonical = JSON.stringify(snapshot, (_key, value: unknown) => {
        if (value && typeof value === 'object' && !Array.isArray(value))
            return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0));
        return value;
    });
    return createHash('sha256').update(canonical).digest('hex');
}

/** Pin private business contracts inside original admission, before queueing or reserving costs. */
export function assertPrivateAiSnapshot(privateCodes: string | undefined, hashes: string | undefined, agentCode: string, snapshot: unknown) {
    if (!privateAiAgentCodes(privateCodes).includes(agentCode)) return;
    try {
        const parsed: unknown = JSON.parse(hashes ?? 'null');
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
        const expected = (parsed as Record<string, unknown>)[agentCode];
        if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected) ||
            privateAiSnapshotDigest(snapshot) !== expected) throw new Error();
    } catch { throw new ServiceUnavailableException('AI private execution contract changed'); }
}
