import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import type { AiAgentSnapshot } from "./ai-center-provider";

export type FixedAgentInputPolicy = Readonly<{
  agentCode: string;
  instructions: string;
  fields: Readonly<Record<string, Readonly<{ characters: number; bytes: number }>>>;
}>;

export function fixedAgentInputPolicy(agentCode: string, policy: FixedAgentInputPolicy): FixedAgentInputPolicy {
  if (!policy || policy.agentCode !== agentCode || typeof policy.instructions !== "string" || !policy.instructions.trim()
    || !policy.fields || typeof policy.fields !== "object" || Array.isArray(policy.fields)
    || Object.keys(policy.fields).length < 1 || Object.keys(policy.fields).length > 20) {
    throw new ServiceUnavailableException("Fixed Agent input policy unavailable");
  }
  const fields = Object.fromEntries(Object.entries(policy.fields).map(([field, limit]) => {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(field) || ["__proto__", "constructor", "prototype"].includes(field)
      || !limit || !Number.isSafeInteger(limit.characters) || limit.characters < 1 || limit.characters > 60000
      || !Number.isSafeInteger(limit.bytes) || limit.bytes < 1 || limit.bytes > 180000) {
      throw new ServiceUnavailableException("Fixed Agent input policy unavailable");
    }
    return [field, Object.freeze({ characters: limit.characters, bytes: limit.bytes })];
  }));
  return Object.freeze({ agentCode, instructions: policy.instructions, fields: Object.freeze(fields) });
}

export function assertAgentInputLengths(input: Readonly<Record<string, string>>, policy?: FixedAgentInputPolicy): void {
  if (policy && !isDeepStrictEqual(Object.keys(input).sort(), Object.keys(policy.fields).sort())) {
    throw new BadRequestException("Invalid Agent input");
  }
  for (const [field, value] of Object.entries(input)) {
    const limit = policy?.fields[field];
    if (value.length > (limit?.characters ?? 2000)
      || (limit && (Buffer.byteLength(value, "utf8") > limit.bytes || value.includes("\0")))) {
      throw new BadRequestException("Invalid Agent input");
    }
  }
}

export function assertFixedAgentInputSnapshot(snapshot: AiAgentSnapshot, policy: FixedAgentInputPolicy): void {
  if (snapshot.source !== undefined || snapshot.agent.code !== policy.agentCode || snapshot.agent.instructions !== policy.instructions
    || snapshot.agent.outputFormat !== "text" || !isDeepStrictEqual(snapshot.agent.skillCodes, [])
    || !isDeepStrictEqual(snapshot.agent.outputFields, []) || !isDeepStrictEqual(snapshot.skills, [])
    || !isDeepStrictEqual([...snapshot.agent.inputFields].sort(), Object.keys(policy.fields).sort())) {
    throw new ServiceUnavailableException("Fixed Agent input policy unavailable");
  }
}
