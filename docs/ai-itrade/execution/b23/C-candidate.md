# IT-B23-C 跨境沟通线索收件箱与跟进闭环

Status: PATCH_READY / TARGET_STATE_TESTS_PASS / TYPE_LINT_SSR_UNAVAILABLE / STOP. This candidate is not CODE_VERIFIED or owner acceptance. Writer has stopped; root owns shared host integration and final real verification.

- Task `task_4e7e4f399d42`, Dispatch `ctx_2173c145857c`, Run `run_ea85fb033593`.
- Registered local worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B23-C`, branch `weiyang86/ITRADE-B23-C`.
- Starting/final HEAD `844e37664f6b07e97098935a62abb9c4f9120227`; clean at start. B22 source integration `task_0d3e06a84b97` CODE_VERIFIED.
- Exact seven-file application/test patch: sibling `candidate.patch`. SHA-256 `4787905fd48e99c4a1c0a56b4ae69a57faebc7fe20bba489392ab150b76c8389`. This handoff and the patch artifact are not recursively included. `git apply --reverse --check` verifies the patch against this candidate.
- No commit because applicable type/lint/SSR gates could not start without independent dependencies. No shared queue/registry edits, push, deployment or public route. Root's eventual formal title is exactly the heading above.

## Actual changes and reuse evidence

All new files live in this directory. There are no edits to original owners or other components.

- `panel.tsx` and `styles.module.css` adapt baseline `docs/ai-itrade/baseline/AI-iTrade-Brain.html:4994` three-pane layout: actual server-paged lead inbox, selected visitor inquiry with saved follow-up history and manual composer, necessary contact/source profile. Existing campaign-workbench CSS supplies typography, fields, buttons, focus and narrow layout. Local grid uses three panes at desktop, two below 1200, stacked below 760; actual 1440/390 rendering is NOT_RUN here.
- `state.ts` is a presentation adapter around the original `../leads/state.ts:createLeadController` at the frozen source SHA. It exposes original snapshot/read/edit/reload/save, opens the actual first inquiry after successful nonempty initial load, guards dirty list/filter/pagination changes and explicitly discards local input. It does not add a messaging owner, API transport, storage, new contacts or data ledger. Original history, response validation, request cancellation, duplicate guard, permission checks and CAS remain the original controller's implementation.
- Exact frozen props: `CrossBorderCommunication({ api: LeadApi, enterprise: { id, name, synthetic? } | null, sessionKey: string, permissions: LeadPermissions, onOpenSource?: (lead: Lead) => void })`. All lead types/status constants import from original `../leads/types.ts`.
- Original `LeadApi.list/detail/update` envelopes stay unchanged. Saving sends only the original `enterpriseId`, `expectedRevision`, `status`, `note` body, with max 2000 characters and original plain-text input bounds. Draft saving preserves the existing status unless the user explicitly selects a different status. No note is rewritten on load, selection, source open or search. Original revisions/changes retain previous saved inputs.
- The search field says 本页筛选 and only filters loaded rows; server paging/status filtering are still original. The count is explicitly the latest list-read snapshot. After a status save moves a loaded lead outside the selected filter, the UI asks the user to refresh to reapply that filter.
- Original `Lead.message` displays as 访客询盘; `LeadChange` displays as 跟进记录. No sent/read/delivered/online/unread or response-time fiction. WhatsApp and email channel controls say 未配置 and are disabled. Manual notes do not claim translation or external delivery. No language parser is introduced; the optional language-heading feature was not needed for this slice.
- Unsaved text locks selection/result-scope changes and source navigation, with an explicit 放弃未保存输入 control and browser-unload guard. 409/uncertain saves preserve the text, lock further saves and require explicit reread; reread preserves input for comparison. A fresh session/enterprise key remounts the owner. Fresh API/permission primitives create a fresh controller, and cleanup disposes/aborts old requests. Current view denial hides all lead content immediately. Detail headings support focus after selection; native inputs/labels, buttons, details and focus styles remain keyboard accessible.

## Existing contract and precise limits

History is present: `LeadDetail = { lead, changes: LeadChange[] }`; the original owner validates revision order, bounded recent-100 history and the latest note/status. No missing-history endpoint or new endpoint is requested. UI shows total follow-ups and actual returned history count, with each saved revision, timestamp, status and note.

Original `Lead` has task/activity/publication IDs but no external source URL. The optional `onOpenSource` receives the unchanged validated original `Lead` and delegates navigation to root; this component creates no URL or grant. Root must use the original source access checks. Without a callback it shows the actual IDs and explains that source navigation is not connected. Technical source IDs are under 来源编号, rather than presented as a fabricated live channel.

Frozen props have no export sink. This component therefore exposes no export action or download and does not call `LeadApi.export`, even when `permissions.export` is true. It accurately points the user to the original activity-lead page's authorized export entry; that page retains its existing same-fence sink. Export denial and read-only status remain separate in the UI.

No API/controller/service/DTO/Guard/schema/migration/menu/public route/registry/environment/dependency/lockfile changes. No credentials read, database read/write, process/terminal control, server startup, external message or paid model call. Foundation was not accessed. Imported code and baseline stay at the frozen source SHA; their existing provenance/licenses remain with their owners.

## Checks actually run

Passed on Node `v24.21.0`, pnpm `10.0.0`:

```sh
node --test apps/web/app/ai-itrade/_components/cross-border-communication/communication.test.mjs
node --check apps/web/app/ai-itrade/_components/cross-border-communication/ssr.test.mjs
git diff --check
git apply --reverse --check apps/web/app/ai-itrade/_components/cross-border-communication/candidate.patch
```

Final state/producer suite: **18 tests, 18 pass, zero failed/skipped/todo**. It uses Node 24's native TS stripping and resolve hook to exercise the actual original controller and API producer without installed dependencies. Coverage: first/nonempty/empty/retry; exact paging/status and local search; original PATCH CAS/body and no automatic contacted state; original immutable history; 2000-character/input bounds; 409 retention/reload; duplicate clicks; uncertain save convergence without another write; dirty selection/discard; read-only/view denial/no export; current 401/403 purging; disposal of late list/detail/save responses; Strict Mode stop/start; foreign-enterprise/detail/history rejection. The producer test supplies synthetic transport responses: it proves the original producer contract, **not real HTTP/database acceptance**. Native TS stripping emits the existing package's MODULE_TYPELESS_PACKAGE_JSON warning; no package setting was changed to suppress it.

Unavailable, with actual startup failure evidence (no successful cases claimed):

```sh
pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/cross-border-communication/tsconfig.json
# exit 254: Command "tsc" not found
pnpm exec eslint apps/web/app/ai-itrade/_components/cross-border-communication --max-warnings=0
# exit 254: Command "eslint" not found
node --test apps/web/app/ai-itrade/_components/cross-border-communication/ssr.test.mjs
# exit 1 before SSR cases: Cannot find module 'ts-node'
```

Neither repo nor apps/web has node_modules; nothing was installed, linked or borrowed. The Next local guide mandated by `apps/web/AGENTS.md` is also absent. The component adds no Next server/routing API. `ssr.test.mjs` is supplied for root's independently installed host and uses its actual original React/ReactDOM packages, not substitute React. It covers all three panes, accurate labels/channels/source IDs, empty/loading/missing scope/read-only, dirty conflict, HTML escaping, denial hiding and session/enterprise remount keys. SSR execution remains NOT_RUN beyond the recorded loader failure. Native interaction/layout tests, lint, types, registered verify:task and real saves remain root responsibilities.

## Integration and remaining verification

Import `CrossBorderCommunication` from this directory's `index.ts`. Root must supply its original fenced `createLeadApi` instance, current enterprise, opaque identity `sessionKey` and original lead permissions. There is no new adapter or prop. Root alone adds the shared host entrance/menu and registers the final verification. No application address was started by this worker; no screenshot or live-page result is claimed.

After applying the patch to the independently installed root checkout, run the four commands above, targeted tsc/lint and the supplied SSR suite. Then use the real host for:

1. Actual nonempty/empty inbox, status filter and server pages. Search must only change 本页匹配, and source callback must locate the real task corresponding to `sourceRecordId`.
2. Save a plain manual draft without a status choice: verify exactly one original PATCH, status unchanged, revision incremented and prior history preserved; refresh/relogin and check actual persistence.
3. Explicitly change a status, save and refresh the filtered list; confirm actual status and prior history. Independently test read-only and export denial through original permissions.
4. Create a genuine concurrent 409: confirm unsaved text/status remain, repeat save sends nothing until reread, and the next save uses the reread revision. Also check an uncertain receipt by rereading rather than repeating a write.
5. Switch identity/enterprise and revoke view while list/detail/save is outstanding; no old contacts, notes or notices may return. Use actual original 401/403 rejection paths and existing root fence.
6. At 1440 and 390 inspect readable stacked layout, long plain text, source disclosure and count labels; use keyboard selection, heading focus, fields, explicit discard and paging. WhatsApp/email stay disabled and no external send request occurs.

Stable selectors: `[data-communication-view="inbox"]`; regions 跨境沟通线索收件箱 / 线索收件箱 / 访客询盘与跟进 / 联系人与来源 / 原始访客询盘 / 跟进记录; pager 线索分页; input 本页筛选; composer 草稿与备注 / 明确选择跟进状态; actions 保存草稿与跟进 / 放弃未保存输入 / 重读并保留输入 / 查看来源任务; disclosure 来源编号.

No downstream task is declared CODE_VERIFIED by this candidate. Root's integration Task must become the real dependency only after shared host, required gates and true success/denial paths pass. **STOP: this Writer will make no further changes unless explicitly dispatched a repair.**

## 总控接收附记

原Writer的STOP与当时NOT_RUN保持。总控确认exited/released后精确接收，使用本仓独立依赖补齐实际SSR、strict、lint及正式verify:task；本批真实HTTP与原生功能证据见M-integration.md和忽略B23-native/HTTP记录。候选本身不是负责人验收。
