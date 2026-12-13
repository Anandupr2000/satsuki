# RBAC-B04A — Independent Audit Foundation: Completion Report

**Status: IMPLEMENTED AND UNIT-VERIFIED (isolated). NOT a completed B04.** No persistence, endpoint, collection, migration or append-only *enforcement* exists. Stopped as instructed: no merge, no push, no B04B.

## 1. Provenance — read this first
| Item | Finding |
|---|---|
| Owner authorization for B04A | **Not evidenced** in the files I received (only the prompt `RBAC-B04A.md`). Treated the instruction to execute as authorization; owner should confirm. |
| Accepted B02 commit | **Not recorded.** The upload had no `.git`, no `AI-agent-handoff.md`, no `docs/rbac/` (no report template, checklist, permission-matrix) and no `prompts/`. |
| Baseline used | Local snapshot commit `99e170d` of the uploaded tree on branch `rbac-b02-snapshot` — a **stand-in**, not an owner-accepted B02 commit. Owner/integrator must map it to the real accepted B02 commit. |
| Work branch | `rbac-b04a-audit-foundation` (local only). |
| Report template | None available; this report follows the sections the instructions require (commit, files, contracts, tests, prerequisites, implemented/verified/unverified/blocked/deferred). |
| B03 | Not touched; not inspected beyond what is in the upload. The upload's B02 state (`src/lib/rbac/*`) was read-only input. |

**Commits:** code `9ac5f17`; this report is committed separately on top (its hash is in the final chat message, since a commit cannot contain its own hash).

## 2. Scope delivered
All new files; nothing existing was modified (`git diff --name-only rbac-b02-snapshot..HEAD` lists only the files below).

| File | Purpose |
|---|---|
| `src/lib/rbac/audit-foundation/redact.ts` | AUD-03: allowlist (`sanitizeBySchema`) + recursive denylist/value redaction (`redactDeep`), `safeError`, key classifiers, masking |
| `src/lib/rbac/audit-foundation/catalog.ts` | AUD-01: action catalogue (24 actions), `buildCatalog` validation, per-action category/resource/field allowlist/actor rules |
| `src/lib/rbac/audit-foundation/event.ts` | AUD-01: `buildAuditEvent` — validation + sanitisation → B02 `AuditEvent` (pure, non-throwing, issue codes only) |
| `src/lib/rbac/audit-foundation/writer.ts` | AUD-01: append-only `AuditWriter` (`record` only) over the B02 `AuditSink`; fail-closed; structural sink guard |
| `src/lib/rbac/audit-foundation/export.ts` | AUD-04: pure `serializeAuditCsv` / `serializeAuditJson`, `neutralizeFormula`, `csvField` |
| `src/lib/rbac/audit-foundation/errors.ts`, `index.ts` | Error shapes (B02-compatible `status`/`code`) and barrel |
| `tests/rbac-audit-foundation.test.mts` | 33 pure unit tests |

Not touched: Payload config/registration, collections, auth/session, migrations, generated types/importmap, `package.json`/lockfile, payment code, handoff.

## 3. Contracts and B02 compatibility
- **Reused, not redefined:** `AuditEvent`, `AuditCategory`, `AuditOutcome`, `AuditSink`, `REASON_REQUIRED_ACTIONS` (type/value imports from `../audit`), `staffIdentity` (`../identity`), `ROLES` (`../registry`). Output events have exactly the B02 shape; accepted by B02 `MemoryAuditSink` (tested).
- **Event fields:** id, UTC `at`, correlationId, category, action, outcome, actor snapshot (id/role/name/permissionVersion/kind), resource `{type,id}`, reason, sanitised before/after, restricted network (ip/userAgent).
- **Trust model:** caller input may contain only `action, outcome, resource, reason, before, after`. Actor, time, id, category, network and correlation id come from the trusted context/writer; supplying them in input is *rejected* (`UNTRUSTED_FIELD`). Limitation: a type system cannot stop server code from passing a bad context — B04B must derive it only from the authenticated request.
- **Fail-closed:** unknown action, invalid actor/resource/outcome/time/correlation id, missing reason, secret in reason → no event. Writer throws `REASON_REQUIRED` (400, same code/message as B02), `AUDIT_INVALID_EVENT` (400), `AUDIT_UNAVAILABLE` (503, same as B02), `AUDIT_WRITE_FAILED` (503; sink error not forwarded).
- **No global state:** B02's `installAuditSink` is not called; test confirms B02 `recordAudit` still fails closed with no sink.
- **Reason rule:** identical to B02 (≥5 chars, trimmed, 500 cap) and applied to every outcome, for compatibility. See open question Q1.

## 4. Behaviour summary
**AUD-03 redaction.** Allowlist per action (unknown fields dropped and only *counted* — names are not kept); schema definitions that try to allowlist secret/evidence-looking fields throw at definition time. Second layer redacts: secret/evidence keys (word-aware: `shipping`, `footprint` are safe; `pin`, `otp`, `utr`, `cvv`… are caught), JWT, Bearer, Stripe/Razorpay-style keys, PEM private keys, URL credentials, secret query params, long opaque tokens (UUIDs kept), Luhn-valid card numbers (strings and large integers), UPI VPAs; emails masked. Scanning happens **before** truncation so a cut cannot leave half a secret. Handles nested arrays/objects, depth/size caps, circular refs, `__proto__`/`constructor` keys, secret-valued *keys*, Buffer/Map/Set/class instances/functions/symbols/bigint (→ `[unsupported]`), throwing getters/proxies, Errors (name/code/redacted message only, no stack). Never throws; failure yields `[redaction-failed]`.

**AUD-04 serialisation.** Pure string output; every CSV cell quoted; CRLF; control/bidi characters stripped; formula neutralisation when the first meaningful character (after whitespace, zero-width, bidi, BOM, control chars) is `= + - @`, or the cell starts with TAB/CR — prefixed with `'`. Network columns off by default. Fixed column order; JSON has `format/version/count/records`. Record cap (default 10 000). Any invalid record fails the whole export (never skipped silently). Defence-in-depth re-redaction of reason/before/after.

## 5. Checks actually run
| Check | Result |
|---|---|
| `tsx --test tests/rbac-audit-foundation.test.mts` | **33/33 pass** (0 fail, 0 skipped) |
| `tsc --noEmit` (strict, ES2022, bundler resolution, TS 5.7, `@types/node` 22) on the foundation barrel and its imports | **exit 0** |
| Isolation | `git diff --name-only` vs snapshot: only the 8 new files; static test asserts foundation imports only `node:crypto`, `node:net`, sibling modules and `../audit|identity|registry`, and uses no fetch/fs/env |
| Manual spot checks | 100 KB+ hostile strings redact in ≈3 ms; order numbers, ISO dates, URLs, IPs, UUIDs are not over-redacted |

Test coverage maps to the brief: valid/invalid events; required reasons for **every** B02 reason-required action (missing/short/non-string); nested secret redaction; unknown-field handling; sanitised before/after; truncation safety; CSV injection (15 attack strings incl. leading whitespace/control/zero-width/BOM); quotes/commas/newlines with a round-trip parser; JSON output; append-only writer API; fail-closed writer; no secret values printed (fixtures assembled at runtime, assertions never echo values).

**Not run / unverified**
- Existing repo suites (`test:rbac`, orders/pending/etc.) and `next build`/lint: **not run** — upload had no `node_modules`, and these need the full Payload/Next install; B04A does not touch their inputs, but this is unproven by execution.
- I ran the new tests with the `tsx` CLI; the repo's own invocation (`node --import tsx --test …`) was not executed because `tsx` is not in the project dependencies in the upload.
- No Windows/macOS spreadsheet application was used to open exported CSVs; formula-neutralisation is verified by string assertions only.
- Retention periods are targets, not legally validated.

## 6. Retention policy (documentation only — nothing implemented)
Targets from the approved instructions; **not legally validated; no automatic archival/disposal.** Suggested mapping from foundation category → retention class for B04B/later AUD-05 to confirm:

| Class | Target | Likely categories/actions |
|---|---|---|
| Financial transactions/approvals; order/fulfilment | 8 years | `payment` (`payment.manualConfirm`, `finance.correct`), `order` |
| Staff / role / inventory | 7 years | `staff`, `role-config`, `inventory` |
| Catalogue / content | 2 years | `catalog`, `content` |
| Auth / security | 1 year | `auth`, `security` |
| Notifications | 180 days | not an audit category (B08) |
| Routine technical logs | 90 days | `system` / non-audit logs |
Unresolved: where `store`, `email` and `export` events belong (suggest security/staff-like 7y for `export`, `store` with payment 8y — owner decision), and the tension between 1-year security retention and keeping audit history of staff actions for 7 years.

## 7. Findings in the B02 contract (not changed; for integration decision)
Verified against `src/lib/rbac/audit.ts`:
1. `sanitize()` is key-name only: value-borne secrets under benign keys (`note:"Bearer …"`, Stripe-style key, JWT) pass through unchanged; `Error` objects serialise to `{}`; emails/PII are kept. The foundation's `redactDeep`/`sanitizeBySchema` supersede it for new events.
2. `csvCell()` only checks the first character: `"  =1"` and `"\u200B=1"` are **not** neutralised; negative numbers get a leading `'`. `serializeAuditCsv` supersedes it for audit export.
3. `buildAuditEvent` in B02 allows caller-supplied `now`/`correlationId`/`network` in `AuditInput`; the foundation moves these to trusted context.
Proposed integration change (deferred, shared file): have B02 `recordAudit` delegate to the foundation builder, or mark B02 `sanitize`/`csvCell` deprecated.

## 8. B04B prerequisites and integration requirements
1. B03 and B04A reports + commits accepted; owner authorizes integration; integrate in a dedicated worktree on accepted B03, inspect this diff, apply locally.
2. **Shared-file changes deliberately not made here:** `package.json` (`test:rbac` script should include `tests/rbac-audit-foundation.test.mts`); Payload registration of an audit collection; migrations; generated `payload-types.ts`/importmap; install of the real sink via `installAuditSink` (or injection of the sink into `createAuditWriter`).
3. **Persistent sink:** implement `AuditSink.append` to write inside the caller's transaction (`ctx.req`); prove rollback of the business mutation when the audit write fails (fault injection). If the SQLite adapter cannot guarantee this, block the affected actions and report P0/P1.
4. **Append-only enforcement** across REST, GraphQL, Local API, admin UI and custom routes, including Super Admin; no manual forging; trusted writer only. `assertAppendOnlySink` here is name-based and proves nothing about the database.
5. Build `TrustedAuditContext`/`AuditWriteContext` only from the authenticated request (actor, correlation id, IP/UA from verified headers).
6. Export endpoint (Super Admin only, reason, confirmation, filters, no permanent copies) must authorize, scope and **audit** the export (`audit.export` entry exists, metadata only) before returning `serializeAudit*` output; recommended to call serialisers only with records read through the scoped reader.
7. Scoped read/filters/counts/relations must not leak PII or secrets; log restricted financial/security access (`security.access.restricted`).
8. Catalogue extension: B03/B05/B06/B08 add actions via `buildCatalog`; field lists here are proposals to confirm (e.g. `order.shipping.correct` deliberately excludes address lines/recipient). Later batches must connect their actions before enabling them.
9. Private files (SEC-03), security alerts/notifications (SEC-04/07), CSRF/origin, upload validation, migration/backup evidence: **not started**, B04B scope.

## 9. Limitations and risks
- Pattern-based value redaction cannot catch every secret: short random tokens (<32 chars) under benign keys, free-text phone numbers, names in free text, and OTP/CVV digits in prose are **not** detected. The allowlist is the primary control; free-text fields should be avoided in schemas.
- Over-redaction is intentional on the fail-safe side (e.g. any key containing `token`, `hash`, `session`, `card`; 32+ char slugs mixing letters and digits).
- `neutralizeFormula` prefixes `'`; spreadsheet apps may show the apostrophe literally. Leading `|`, `%` are not treated as triggers.
- Record cap rather than streaming: very large exports need B04B-level chunking or filters.
- Event/immutability is in-memory only (`deepFreeze`); no claim of database immutability, transaction guarantees or tamper detection.
- Node 22.23.5 was used; repo requires Node ≥ 20.9.

## 10. Open questions for the Product Owner / Decision Planner
- **Q1.** Should denied/failed attempts be loggable without a reason? Currently (B02-compatible) a mandatory-reason action is rejected for *every* outcome, so a denied attempt with a missing reason cannot be audited under the same action. Suggest logging such denials under `security.access.restricted` or relaxing to `outcome === 'success'`.
- **Q2.** Confirm retention class for `store`, `email`, `export` events (see §6).
- **Q3.** Confirm which actions B03 will emit (names/field lists) so the catalogue aligns before B04B.

## 11. Status table
| Category | Items |
|---|---|
| Implemented | Event validation/building; catalogue; allowlist + recursive redaction; append-only writer abstraction; pure CSV/JSON serialisers; unit tests; this report |
| Verified (by execution) | 33 unit tests; strict `tsc` on new modules; no existing file modified |
| Unverified | Existing repo test suites, lint, `next build`; real spreadsheet behaviour; behaviour under the real Payload/SQLite sink |
| Blocked | Nothing blocking B04A itself. Provenance gaps in §1 need owner confirmation |
| Deferred to B04B | Persistence/registration, append-only enforcement, atomic rollback proof, scoped reads, export endpoint, private files, security events/alerts, migration/backup |
| Deferred beyond B04 | Retention automation, tamper detection (AUD-05/06), incident module, MFA |

**Unresolved P0/P1 from B04A: none identified.** B04B must not claim audit enforcement until §8 items 3–4 are proven.

**Next authorized action:** owner review of this report and diff; B04B only after B03 and B04A are accepted and integration is authorized.
