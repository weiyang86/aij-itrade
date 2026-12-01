# IT-B21-D candidate handoff — STOP

Task `task_bc772ed6e016`; Dispatch `ctx_b9910eae1603`; Writer directory `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B21-D`; branch `weiyang86/ITRADE-B21-D`; starting/current HEAD `e459d468457a0556fc4336b1405230d57bf96b1b`. B20 dependency `task_2761a0b34a88` CODE_VERIFIED. Formal Orca/local evidence only; no fake Linear Issue. Writer is STOP after this handoff. Root owns formal registered verification, queue updates, integration and any card commit; no Worker commit or push was made.

## Exact changes

All changes are new files under `scripts/ai-itrade/b21-contract-tools/`: `sources.mjs`, `contract.mjs`, `verify.mjs`, `transport.mjs`, `http.mjs`, `temporary.mjs`, `audit.mjs`, `safety.test.mjs`, `README.md` and this note. `candidate.patch` packages these files, excluding itself. No implementation/owner/host/route/permission/schema/registry/lockfile/dependency files changed.

- Real A/B/C producer serializers feed their existing UI validators and original SDK/envelope/fence. Existing producer-driven UI tests are reused, including selected original versions, download receipts, request-key recovery and source-denial clearing.
- Root-injected existing-session transport has no login, paid-call or refresh capability; only GET and explicitly opted-in denied-result PATCH probes are admitted. Private file paths are explicit, owner-only, nonsymlink files; request evidence excludes sessions, headers, bodies and query strings.
- Read-only HTTP matrix checks actual persisted index/chunk input and citations, historical paging, exact saved-plan/canonical generation binding and selected versions, plus legacy unlinked records. Separate root-callable denial helpers cover indexed/enterprise/generic knowledge citation paths and linked/original generation list/detail/export/optional edit refusal.
- Root-only temporary-denial helpers use original guarded `h.sql`, current active pretest checks, whole-row CAS and `try/finally` restoration. No historical grant/publication restoration or identity/permission algorithm is added. Unknown write outcome or concurrent changes remain explicitly unresolved for root inspection.
- Actual C contract uses original JSON envelope with CSV metadata, not an HTTP CSV stream. Tools reuse C's actual route constant/columns/serializer/UI validator and original CSV escaping, with same-range 50-row pagination, exact ordered CSV comparison and a fail-closed 500 limit.

## Source and verification evidence

A/B were read from the primary integrated working tree at `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`; C was read from root-confirmed STOP/stable `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B21-C`. No primary/C files were written. The initial C-source absence was escalated; root provided its registered source, resolving the offline contract dependency. An intermediate same-range assertion caught the original sample's default page size of 20 versus C's actual 50-row contract; the bridge now uses the original production serializer with the actual requested size and passed.

SHA256 source snapshots:

| File | SHA256 |
| --- | --- |
| A `contract-sample.ts` | `d27575939d555b8edd6d17cb97721f00e6c69b31be9a534aa39379c6ecd6ab37` |
| B `contract-sample.ts` | `164f59c8f9d8edc7c6dec6558f1391ba52241b4a90884dfa1d55d5131039f3e5` |
| C `serializer.ts` | `cd1bc62ba17cdbbba5c91e782c6ede16a0f422dd8d6359200a4117871c60047c` |
| C `generate-contract-samples.ts` | `6bc6f3d98a381926752d940daeeb6b9444d9ea54e2199919c1e48588bf64504e` |

Final commands on 2026-12-02 CST:

```sh
node scripts/ai-itrade/b21-contract-tools/verify.mjs --source-root '/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade' --audit-root /Users/lei/orca/workspaces/aij-itrade/ITRADE-B21-C
node '/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/node_modules/eslint/bin/eslint.js' --config '/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/eslint.config.mjs' scripts/ai-itrade/b21-contract-tools --max-warnings=0
git diff --check
```

Results: seven production-source contract groups PASS, 44/44 tests PASS (A 11, B 15, C 8, D safety 10), lint exit 0, diff check exit 0. Existing producer UI suites emitted the known SSR Portal and Node `fs.Stats` deprecation warnings; no warning was suppressed. Root's existing dependencies were read directly for source-only checks; no install, symlink, shared `node_modules`, build, `.env`, credentials or private fixture was read or created by Worker. Tests use in-memory fetch/SQL doubles and original producer data; their success is not live HTTP/DB/model evidence.

## Root acceptance still required

No live HTTP, Worker DB write, credential read, model/provider call, terminal control, running product URL, full build/typecheck or `verify:task` is claimed. Root must reshape its actual private `B21-reference.json` into the documented question/generation arrays in memory (or pass a private normalized file), provide existing sessions, run actual success/refusal/source-withdrawal/query-revocation and same-range CSV paths, and record original audit/cost/retention truths. Root's latest instruction prohibits paid replays; the replay assertion consumes only existing evidence and does not authorize another call.

The C stable source is verified offline; root reruns against integrated C after its frozen native acceptance window. Generic citation exception-filter envelopes differ from B9's legacy generic-message assertion; use the provided current-session transport or a root adapter for those rejection probes. Cleanup failures and uncertain mutation outcomes must be resolved before acceptance. Tools are not business-feature completion; final batch status remains root/owner-controlled.
