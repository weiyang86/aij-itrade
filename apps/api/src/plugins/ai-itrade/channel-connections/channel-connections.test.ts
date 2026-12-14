import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ConflictException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import {
  CHANNEL_IDS, deriveStatus, emptyPresence, emptyPublic, mergeSecrets, parseEnterpriseChannelConnections,
  parseSaveChannelConnection, presenceFromSecrets, secretsFullyConfigured,
} from "./contract";
import { ChannelConnectionsAdminController, ChannelConnectionsClientController } from "./controllers";
import { encryptSecrets, decryptSecrets, resolveChannelSecretsKey } from "./secrets";
import { ChannelConnectionsService } from "./service";
import type { ChannelConnectionRow } from "./repository";

const KEY = "a".repeat(64);
const ENTERPRISE_A = "25584760-4e63-5b97-ade6-0bfb654f1e75";
const ENTERPRISE_B = "35584760-4e63-5b97-ade6-0bfb654f1e76";
const PROJECT_PROFILE_ID = "7f2c1a90-4e63-5b97-ade6-0bfb654f1e10";
const PROJECT_CODE = "ai-itrade";

function row(patch: Partial<ChannelConnectionRow> = {}): ChannelConnectionRow {
  return {
    id: "row-1", projectId: PROJECT_PROFILE_ID, enterpriseId: ENTERPRISE_A, channel: "telegram",
    publicConfig: JSON.stringify({ callbackUrl: "https://hooks.example.com/tg" }),
    secretsCipher: null, secretsIv: null, secretsTag: null, status: "unconfigured", verifiedAt: null,
    version: 1, updatedByMemberId: "member-A", createdAt: new Date("2026-12-14T00:00:00.000Z"),
    updatedAt: new Date("2026-12-14T00:00:00.000Z"), ...patch,
  };
}

function plugins(projectId = PROJECT_PROFILE_ID) {
  return { projectId: async () => projectId } as never;
}

test("secret cipher round-trip never embeds plaintext and rejects wrong AAD", () => {
  const key = resolveChannelSecretsKey(KEY);
  const payload = encryptSecrets(JSON.stringify({ botToken: "123456:ABCDEFGHIJKLMNOPQRST" }), key, "p:e:telegram");
  assert.doesNotMatch(payload.cipher + payload.iv + payload.tag, /botToken|ABCDEF/);
  assert.equal(JSON.parse(decryptSecrets(payload, key, "p:e:telegram")).botToken, "123456:ABCDEFGHIJKLMNOPQRST");
  assert.throws(() => decryptSecrets(payload, key, "other-aad"));
});

test("status derivation never marks connected from save completeness alone", () => {
  const pub = { callbackUrl: "https://hooks.example.com/tg" };
  const presence = { botToken: true };
  assert.equal(secretsFullyConfigured("telegram", presence, pub), true);
  assert.equal(deriveStatus(presence, pub, "telegram", false), "saved");
  assert.equal(deriveStatus(presence, pub, "telegram", true), "connected");
  assert.equal(deriveStatus(emptyPresence("telegram"), emptyPublic("telegram"), "telegram", false), "unconfigured");
});

test("secret write omit keeps previous, null clears, string replaces", () => {
  const previous = { botToken: "123456:OLDTOKENVALUEHERE" };
  assert.deepEqual(mergeSecrets("telegram", previous, {}), previous);
  assert.deepEqual(mergeSecrets("telegram", previous, { botToken: null }), {});
  assert.deepEqual(mergeSecrets("telegram", previous, { botToken: "123456:NEWTOKENVALUEHERE" }), { botToken: "123456:NEWTOKENVALUEHERE" });
  assert.deepEqual(presenceFromSecrets("telegram", mergeSecrets("telegram", previous, { botToken: null })), { botToken: false });
});

test("save contract rejects plaintext echo shapes and fake connected fields", () => {
  assert.throws(() => parseSaveChannelConnection({
    enterpriseId: ENTERPRISE_A, channel: "telegram", expectedVersion: 0,
    public: { callbackUrl: "http://insecure.example" }, secrets: { botToken: "123456:ABCDEFGHIJKLMNOPQRST" },
  }));
  assert.throws(() => parseEnterpriseChannelConnections({
    enterpriseId: ENTERPRISE_A,
    channels: CHANNEL_IDS.map(id => ({
      id, label: id === "wecom" ? "企业微信" : id === "whatsapp" ? "WhatsApp" : "Telegram",
      status: "connected", version: 1, updatedAt: "2026-12-14T00:00:00.000Z", verifiedAt: null,
      public: emptyPublic(id), secrets: emptyPresence(id),
    })),
  }));
});

test("client read/save are enterprise-scoped and never return secret plaintext", async () => {
  const store = new Map<string, ChannelConnectionRow>();
  const repository = {
    async listForEnterprise(_tx: unknown, projectId: string, enterpriseId: string) {
      return [...store.values()].filter(item => item.projectId === projectId && item.enterpriseId === enterpriseId);
    },
    async listForProject() { return [...store.values()]; },
    async find(_tx: unknown, projectId: string, enterpriseId: string, channel: string) {
      return store.get(`${projectId}:${enterpriseId}:${channel}`) ?? null;
    },
    async create(_tx: unknown, data: Omit<ChannelConnectionRow, "id" | "createdAt" | "updatedAt" | "verifiedAt" | "version"> & { version?: number }) {
      const created = row({
        id: `row-${store.size + 1}`, ...data, version: 1, verifiedAt: null,
        createdAt: new Date("2026-12-14T01:00:00.000Z"), updatedAt: new Date("2026-12-14T01:00:00.000Z"),
      });
      store.set(`${created.projectId}:${created.enterpriseId}:${created.channel}`, created);
      return created;
    },
    async update(_tx: unknown, previous: ChannelConnectionRow, data: {
      publicConfig: string; secretsCipher: string | null; secretsIv: string | null; secretsTag: string | null;
      status: string; updatedByMemberId: string; expectedVersion: number;
    }) {
      if (previous.version !== data.expectedVersion) throw new Error("channel-connection-version-conflict");
      const next = row({
        ...previous, ...data, version: previous.version + 1, verifiedAt: null,
        updatedAt: new Date("2026-12-14T02:00:00.000Z"),
      });
      store.set(`${next.projectId}:${next.enterpriseId}:${next.channel}`, next);
      return next;
    },
    async listEnterprises(_tx: unknown, projectId: string) {
      assert.equal(projectId, PROJECT_PROFILE_ID);
      assert.notEqual(projectId, PROJECT_CODE);
      return [
        { id: ENTERPRISE_A, code: "A", name: "企业甲", synthetic: false },
        { id: ENTERPRISE_B, code: "B", name: "企业乙", synthetic: false },
      ];
    },
  };
  const audits: unknown[] = [];
  const access = {
    async run(_r: unknown, action: string, intent: { enterpriseId: string; event: string }, callback: (scope: {
      tx: { auditLog: { create: (input: { data: unknown }) => Promise<void> } };
      projectId: string; enterpriseId: string; memberId: string; workspaceId: string;
    }) => Promise<unknown>) {
      assert.ok(["view", "operate"].includes(action));
      assert.equal(intent.event.startsWith("marketing-task.channel-connections"), true);
      return callback({
        tx: { auditLog: { create: async input => { audits.push(input.data); } } },
        projectId: PROJECT_PROFILE_ID, enterpriseId: intent.enterpriseId, memberId: "member-A", workspaceId: "ws-A",
      });
    },
  };
  const service = new ChannelConnectionsService(
    repository as never,
    { $transaction: async (fn: (tx: never) => Promise<unknown>) => fn({} as never) } as never,
    access as never,
    new ConfigService({ projectId: PROJECT_CODE, channelConnectionSecretsKey: KEY, webUrl: "http://127.0.0.1:3655" }),
    plugins(),
  );

  const empty = await service.clientRead({} as never, { enterpriseId: ENTERPRISE_A });
  assert.equal(empty.channels.every(item => item.status === "unconfigured"), true);
  assert.doesNotMatch(JSON.stringify(empty), /botToken":"|accessToken":"|appSecret":"/);

  const saved = await service.clientSave({ correlationId: "corr-1" } as never, {
    enterpriseId: ENTERPRISE_A, channel: "telegram", expectedVersion: 0,
    public: { callbackUrl: "https://hooks.example.com/tg-a" },
    secrets: { botToken: "123456:ABCDEFGHIJKLMNOPQRST" },
  });
  const telegram = saved.channels[0]!;
  assert.equal(telegram.id, "telegram");
  assert.equal(telegram.status, "saved");
  assert.equal((telegram.secrets as { botToken: boolean }).botToken, true);
  assert.equal(telegram.verifiedAt, null);
  assert.doesNotMatch(JSON.stringify(saved), /ABCDEFGHIJKLMNOPQRST|123456:/);
  assert.equal(String(telegram.status), "saved");

  // Enterprise B cannot see enterprise A ciphertext through its own snapshot.
  const other = await service.clientRead({} as never, { enterpriseId: ENTERPRISE_B });
  const otherTelegram = other.channels[0]!;
  assert.equal(otherTelegram.id, "telegram");
  assert.equal(otherTelegram.status, "unconfigured");
  assert.equal((otherTelegram.secrets as { botToken: boolean }).botToken, false);

  // Leave empty secret keeps previous; response still masks.
  const kept = await service.clientSave({ correlationId: "corr-2" } as never, {
    enterpriseId: ENTERPRISE_A, channel: "telegram", expectedVersion: 1,
    public: { callbackUrl: "https://hooks.example.com/tg-a2" },
    secrets: {},
  });
  const keptTelegram = kept.channels[0]!;
  assert.equal(keptTelegram.id, "telegram");
  assert.equal((keptTelegram.secrets as { botToken: boolean }).botToken, true);
  assert.equal(keptTelegram.status, "saved");

  const admin = await service.adminStatusesWithTx({} as never, PROJECT_PROFILE_ID);
  const enterpriseA = admin.enterprises.find(item => item.enterpriseId === ENTERPRISE_A)!;
  assert.equal(enterpriseA.channels.find(item => item.id === "telegram")!.status, "saved");
  assert.equal(enterpriseA.channels.find(item => item.id === "telegram")!.configured, true);
  assert.doesNotMatch(JSON.stringify(admin), /ABCDEF|botToken":"|secretsCipher/);

  await assert.rejects(service.clientSave({} as never, {
    enterpriseId: ENTERPRISE_A, channel: "telegram", expectedVersion: 1,
    public: { callbackUrl: "https://hooks.example.com/tg-a2" }, secrets: {},
  }), ConflictException);

  assert.ok(audits.every(item => !JSON.stringify(item).includes("ABCDEFGHIJKLMNOPQRST")));
});

test("admin statuses resolve project_profile.id so enterprises are not empty when config projectId is a code", async () => {
  const lookedUp: string[] = [];
  const repository = {
    async listEnterprises(_tx: unknown, projectId: string) {
      lookedUp.push(projectId);
      if (projectId === PROJECT_CODE) return [];
      assert.equal(projectId, PROJECT_PROFILE_ID);
      return [
        { id: ENTERPRISE_A, code: "A", name: "企业甲", synthetic: false },
        { id: ENTERPRISE_B, code: "B", name: "企业乙", synthetic: true },
      ];
    },
    async listForProject(_tx: unknown, projectId: string) {
      assert.equal(projectId, PROJECT_PROFILE_ID);
      return [];
    },
  };
  const service = new ChannelConnectionsService(
    repository as never,
    { $transaction: async (fn: (tx: never) => Promise<unknown>) => fn({} as never) } as never,
    { run: async () => assert.fail("no") } as never,
    new ConfigService({ projectId: PROJECT_CODE, channelConnectionSecretsKey: KEY }),
    plugins(PROJECT_PROFILE_ID),
  );
  const adminRequest = { user: { id: "fz-admin" }, adminSession: { sub: "fz-admin" } } as never;
  const snapshot = await service.adminStatuses(adminRequest, {});
  assert.deepEqual(lookedUp, [PROJECT_PROFILE_ID]);
  assert.equal(snapshot.enterprises.length, 2);
  assert.equal(snapshot.enterprises[0]!.enterpriseId, ENTERPRISE_A);
  assert.equal(snapshot.enterprises[0]!.name, "企业甲");
  assert.equal(snapshot.enterprises[0]!.synthetic, false);
  assert.equal(snapshot.enterprises[1]!.enterpriseId, ENTERPRISE_B);
  assert.equal(snapshot.enterprises[1]!.synthetic, true);
  assert.equal(snapshot.enterprises.every(item => item.channels.length === 3), true);
  assert.equal(snapshot.enterprises.every(item => item.channels.every(channel => channel.status === "unconfigured")), true);
  assert.doesNotMatch(JSON.stringify(snapshot), /botToken|accessToken|appSecret|secretsCipher|测试|合成/);
});

test("admin controller requires config permission metadata; admin session gate rejects anonymous", async () => {
  assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, ChannelConnectionsAdminController), ["admin.config.manage"]);
  const service = new ChannelConnectionsService(
    { listEnterprises: async () => [], listForProject: async () => [] } as never,
    { $transaction: async (fn: (tx: never) => Promise<unknown>) => fn({} as never) } as never,
    { run: async () => assert.fail("no") } as never,
    new ConfigService({ projectId: PROJECT_CODE, channelConnectionSecretsKey: KEY }),
    plugins(),
  );
  await assert.rejects(async () => service.adminStatuses({} as never, {}), /Administrator session required/);
  await assert.rejects(async () => service.adminStatuses({ user: { id: "a" }, adminSession: { sub: "a" } } as never, { workspaceId: "x" }), /Invalid channel connections query/);
  assert.ok(ChannelConnectionsClientController);
});
