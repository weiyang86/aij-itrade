import assert from "node:assert/strict";
import { b35Live } from "./b35-live-tools.mjs";

assert.deepEqual(process.argv.slice(2), ["--execute"]);
const live = await b35Live();
const { state, enterpriseId, query, json, key, save } = live;
const activity = state.activities;
const marketing = state.marketing;
assert.ok(marketing.campaign && marketing.generationId);
const campaignId = marketing.campaign.id;
const campaigns = "/client/plugins/ai-itrade/campaigns";
const publications = "/client/plugins/ai-itrade/campaign-publications";
const leads = "/client/plugins/ai-itrade/leads";
const handover = "/client/plugins/ai-itrade/marketing-tasks/" + marketing.task.id + "/collaboration/handover";
try {
  if (!activity.publication) {
    const candidate = await json("activity_before_publish", campaigns + "/" + campaignId + query);
    const body = { enterpriseId, campaignId, expectedRevision: candidate.campaign.revision, idempotencyKey: key("direct-publish") };
    await json("direct_missing_permission", publications + "/direct", 403, { actor: "clients.applicant", method: "POST", body });
    await json("direct_anonymous", publications + "/direct", 401, { actor: "anonymous", method: "POST", body });
    await json("direct_extra_review", publications + "/direct", 400, { method: "POST", body: { ...body, reviewId: "forged" } });
    activity.publication = await json("activity_direct_publish", publications + "/direct", 201, { method: "POST", body });
    assert.equal(activity.publication.reviewId, null);
    assert.equal(activity.publication.publicationMode, "direct");
    assert.equal(activity.publication.taskId, marketing.task.id);
    assert.equal(activity.publication.generationId, marketing.generationId);
    save();
    const replay = await json("activity_publish_replay", publications + "/direct", 201, { method: "POST", body });
    assert.equal(replay.id, activity.publication.id);
  }
  const publicPath = "/public/plugins/ai-itrade/campaigns/" + activity.publication.publicSlug;
  if (!activity.withdrawn) {
    const visible = await json("actual_public_page", publicPath, 200, { actor: "anonymous" });
    assert.equal(visible.publicationId, activity.publication.id);
    assert.equal("taskId" in visible, false);
    const contact = { contactName: "B35 合成采购联系人", email: state.namespace + "@example.test", company: "Synthetic Buyer", message: "希望了解示例设备资料", consent: true };
    await json("public_consent_required", publicPath + "/leads", 400, { actor: "anonymous", method: "POST", body: { ...contact, consent: false } });
    assert.deepEqual(await json("public_form_lead", publicPath + "/leads", 201, { actor: "anonymous", method: "POST", body: contact }), { received: true });
    assert.deepEqual(await json("public_form_duplicate", publicPath + "/leads", 201, { actor: "anonymous", method: "POST", body: { ...contact, message: "Duplicate payload must not overwrite" } }), { received: true });
    activity.publicLeadSubmitted = true;
    save();
  }
  if (!activity.manualLead) {
    activity.manualLead = await json("manual_activity_lead", leads, 201, { method: "POST", body: { enterpriseId, campaignId,
      idempotencyKey: key("manual-lead"), contactName: "B35 手工录入联系人", email: "manual-" + state.namespace + "@example.test",
      company: "Synthetic Distributor", message: "在活动中手工记录的合作意向" } });
    assert.equal(activity.manualLead.lead.source, "manual");
    assert.equal(activity.manualLead.lead.publicationId, null);
    assert.equal(activity.manualLead.lead.consent, null);
    assert.equal(activity.manualLead.lead.consentAt, null);
    assert.equal(activity.manualLead.lead.recordedByMemberId, live.scoped.fixture.clients.author.id);
    save();
  }
  const listing = await json("activity_scoped_leads", leads + query + "&campaignId=" + campaignId + "&page=1&pageSize=20");
  const manual = listing.items.find(item => item.id === activity.manualLead.lead.id);
  const form = listing.items.find(item => item.source === "landing-form");
  assert.ok(manual && form && listing.total === 2);
  assert.equal(form.consent, true);
  assert.ok(form.consentAt && form.publicationId === activity.publication.id);
  assert.equal(form.message, "希望了解示例设备资料");
  activity.formLead = form;
  if (!activity.followup) {
    const body = { enterpriseId, expectedRevision: manual.revision, status: "contacted", note: "B35 合成验收跟进记录" };
    activity.followup = await json("manual_lead_followup", leads + "/" + manual.id, 200, { method: "PATCH", body });
    await json("manual_lead_stale_cas", leads + "/" + manual.id, 409, { method: "PATCH", body });
    save();
  }
  for (const [actor, expected] of [["anonymous", 401], ["clients.outsider", 403]]) {
    await json("lead_parent_denied_" + expected, leads + "/" + manual.id + query, expected, { actor });
    await json("activity_list_denied_" + expected, leads + query + "&campaignId=" + campaignId, expected, { actor });
  }
  const exported = await json("activity_lead_export", leads + "/export" + query + "&campaignId=" + campaignId);
  assert.equal(exported.total, 2);
  assert.ok(exported.csv.includes("manual") && exported.csv.includes("landing-form"));
  const before = await json("handover_creator_responsible", handover + query);
  if (!activity.handover) {
    const targets = await json("handover_actual_members", handover + "/members" + query);
    const target = targets.members.find(member => member.memberId === live.scoped.fixture.clients.applicant.id);
    assert.ok(target, "Original active same-enterprise member must already have required grants");
    const body = { enterpriseId, memberId: target.memberId, expectedRevision: before.revision };
    activity.handover = await json("handover_confirm", handover, 201, { method: "POST", body });
    assert.equal(activity.handover.creator.memberId, before.creator.memberId);
    assert.equal(activity.handover.responsible.memberId, target.memberId);
    await json("handover_stale_cas", handover, 409, { method: "POST", body });
    const delegated = await json("responsible_without_assign", handover + query, 200, { actor: "clients.applicant" });
    assert.equal(delegated.canHandover, true);
    activity.restored = await json("responsible_transfer_back", handover, 201, { actor: "clients.applicant", method: "POST", body: {
      enterpriseId, memberId: before.creator.memberId, expectedRevision: delegated.revision } });
    assert.equal(activity.restored.creator.memberId, before.creator.memberId);
    assert.equal(activity.restored.responsible.memberId, before.creator.memberId);
    assert.ok(activity.restored.history.length >= 2);
    save();
  }
  const task = await json("task_after_handover", "/client/plugins/ai-itrade/marketing-tasks/" + marketing.task.id + query);
  assert.equal(task.revision, marketing.task.revision);
  assert.equal(task.ownerMemberId, marketing.task.ownerMemberId);
  if (!activity.withdrawn) {
    activity.withdrawn = await json("direct_withdraw", publications + "/" + activity.publication.id + "/withdraw", 201, { method: "POST", body: {
      enterpriseId, campaignId, expectedPublicationRevision: 1, idempotencyKey: key("withdraw") } });
    assert.equal(activity.withdrawn.status, "withdrawn");
    save();
    await json("withdrawn_public_denied", publicPath, 404, { actor: "anonymous" });
    const candidate = await json("activity_current_version", campaigns + "/" + campaignId + query);
    const updated = await json("activity_new_public_version", campaigns + "/" + campaignId, 200, { method: "PATCH", body: { enterpriseId,
      expectedRevision: candidate.campaign.revision, template: { ...candidate.template, ctaText: "咨询产品与合作" } } });
    activity.finalPublication = await json("activity_republish_new_version", publications + "/direct", 201, { method: "POST", body: {
      enterpriseId, campaignId, expectedRevision: updated.campaign.revision, idempotencyKey: key("publish-new-version") } });
    save();
  }
  const finalPage = await json("final_public_link", "/public/plugins/ai-itrade/campaigns/" + activity.finalPublication.publicSlug, 200, { actor: "anonymous" });
  assert.equal(finalPage.publicationId, activity.finalPublication.id);
  activity.publicUrl = "http://127.0.0.1:4775/ai-itrade/public/campaigns/" + activity.finalPublication.publicSlug;
  state.checks.push({ card: "activities", name: "Direct publication without review, exact private source tuple, public allowlist, original idempotency and withdrawal/new-version publication" },
    { card: "activities", name: "Manual and public form leads share original activity; honest distinct consent/actor/source, duplicate payload protection, follow-up CAS and CSV" },
    { card: "activities", name: "Creator/current responsibility, original active target grants, transfer by responsible actor without assign, stale409, preserved content and creator" },
    { card: "activities", name: "Missing publisher permission403, anonymous401, cross-enterprise403, no forged review input, withdrawn public404" });
  save();
  const evidence = await live.finish("activities");
  console.log(JSON.stringify({ status: evidence.status, sourceDigest: evidence.sourceDigest, newModelRequests: evidence.newModelRequests,
    campaignId, leads: listing.total, publicUrl: activity.publicUrl, responsibilityRevision: activity.restored.revision }));
} catch (error) {
  state.activitiesFailure = { at: new Date().toISOString(), message: error.message };
  save();
  throw error;
}
