---
name: ao-headless-module-dev
description: Build, review, or verify an AO Headless module integrated into general agents (WorkBuddy, Pi Host) via ao-core + dual MCP/CLI + out-of-band approval + thin SKILL.md. Fire when planning R0-R5 stages, enforcing anti-bypass guardrails, adding MCP/runtime tools, or running real-conversation replay; skip for pure apps/ao-workbench styling or upstream DDA/DKA/DOA edits.
---

# AO Headless Module Delivery Workflow

Carry an AO Headless module cleanly from host capability probing through real-conversation replay on a general agent host while enforcing [工程规范 §5.3](../../../docs/engineering-workflow.md).

Consult the detailed checklists in [Headless 模块开发手册 §3](../../../docs/headless-module-playbook.md) when verifying guardrails, and review the five real-world failure chains in [老客召回试点复盘 §3](../../../docs/retrospectives/2026-12-18-recall-headless-pilot-retrospective.md) whenever designing MCP tool surfaces or historical queries.

## Stage 0 — Probe the Target Host (R0)

Verify on the actual target host machine before writing business logic:
1. Mount a minimal stdio MCP server with injected `env` paths and confirm tool discovery (`tools/list`) succeeds.
2. Verify out-of-band loopback URL launch (`http://127.0.0.1:<port>/...`) writes a verifiable local hit log.

**Completion criterion**: Concrete host environment variables, binary path requirements, and deep-link probe logs are recorded in `openspec/changes/<id>/`.

## Stage 1 — Clear Upstream G-UP Gate & Scope

1. Collect explicit readiness receipts from all required upstream repos (DDA contract/snapshot, DKA rule anchors + acceptance cases, DOA SHACL shapes); file a contract change if any required high-frequency entity dimension (e.g., store province/city) is missing.
2. Freeze `openspec/changes/<id>/spec.md` and vertical-slice GitHub Issues before implementation.

**Completion criterion**: All upstream receipts are `PASS` (3/3), missing cross-repo dimensions have explicit contract plans, and allowed file paths are frozen.

## Stage 2 — Build Pre-Computed `@ao/core` Kernel (R1)

Push every judgment, boundary, and identity invariant into deterministic TypeScript so the LLM only narrates results:
- Return raw integer numerators/denominators alongside ratios and lift (`treatment_returned`, `control_returned`).
- Enforce explicit closure (`sum(buckets) + pending_review_count === total`) and historical cutoff filtering (`first_order_date <= stat_month` or active on/before `stat_month`) when querying historical periods on newer snapshots.
- Compute statistical significance (`p_value`, `statistically_significant`) and plain-language `disclosure` distinguishing pre-experiment sample design tier from post-hoc statistical significance.
- Use `Math.min(n - 1, Math.ceil(n * ratio - 1e-12))` when enforcing minimum holdout floors (`n >= 5`).

**Completion criterion**: Every C-series/DKA acceptance case and boundary edge case passes in `vitest` after genuine RED-to-GREEN runs, with zero `NaN` or financial estimation fallbacks.

## Stage 3 — Wire Anti-Bypass MCP, `ao-cli` Parity & Runtime Gates (R2)

Implement the **Anti-Bypass Triad** from `清单 A` in [Headless 模块开发手册](../../../docs/headless-module-playbook.md):
1. Provide dedicated read-only discovery tools on `upstream-readonly-mcp` for every natural-language entity lookup (`province`/`city`/`keyword`) and on-demand DKA card excerpt retrieval (`include_card_excerpt` + `section_query`); surface explicit coverage warnings (`manual_review_required`) on unmatched cross-source joins (`FULL OUTER JOIN`).
2. Embed DOA SHACL validation directly inside every runtime tool handler and delivery manifest export path (`DOA_ROOT` -> Fail-Closed on load or validation error); keep `ao-cli` flags 1:1 with MCP schemas.
3. For immutable locked records (such as L4 reviews), keep `action="run"` strictly locked (`RECALL_REVIEW_LOCKED`) and provide a read-only `action="get"` path that supports delivery pack export and renders `'—'` safely for legacy records missing newer fields.

**Completion criterion**: `CLI ≡ MCP` parity tests pass, every runtime envelope includes `doa_validation`, and read-only paths never mutate locked storage or leak PII / `member_key`.

## Stage 4 — Enforce Out-of-Band Approval & Isolated Outputs (R3)

1. Strip all approval and threshold-mutation actions from MCP schemas, CLI flags, and Skill text; require `preview` -> `issue` (`run_id`, `gate_token`, `summary_digest`) -> browser approval on `127.0.0.1` authenticated by the local OS user.
2. Enforce non-overlapping, out-of-repo paths separating controlled export payloads (`member_key` + HMAC-SHA256) from delivery packs (`-report.md` / `-manifest.json`, zero `member_key`, I7 PII scan before disk write).

**Completion criterion**: Unapproved or digest-tampered exports fail closed, controlled exports verify against offline restore HMAC checks, and delivery directories contain zero controlled keys or PII.

## Stage 5 — Package Thin Skill & Poison-Pill Tests (R4)

1. Write a host-agnostic `skills/<module>/SKILL.md` routing each natural-language task positively to the required read-only discovery tool first, enforcing plain-language three-part chat replies (conclusion & actions first, plain Chinese metrics, HTML report preview URL), keeping technical traceability collapsed inside HTML `<details>` rather than exposed in default chat, and pairing positive routing with explicit bans against direct disk/Parquet/DuckDB reads. (Keep `ao-host`'s 6-skill loader untouched unless product scope explicitly adds it.)
2. Run full gate checks: `pnpm typecheck && pnpm build && pnpm test`, `pnpm check:sdk-boundary`, `pnpm smoke`, `verify_repository_boundary.py`, `compileall`, and `.d.ts` path hygiene.

**Completion criterion**: Independent read-only `SDD·TDD 独立复核者` returns `VERDICT: PASS` with zero real business data anywhere in the repository.

## Stage 6 — Run Real-Conversation Replay & Sync 3 Ends (R5)

After PR merge, 3-end sync (`origin/main` / Mac mini / MacBook), target host build, and `SKILL.md` SHA-256 verification:
- Execute all replay prompts (`RP-01` through `RP-07`) from `清单 D` in [Headless 模块开发手册](../../../docs/headless-module-playbook.md) on the live host (WorkBuddy) against a desensitized real snapshot and verify plain-language chat replies, readable self-contained HTML reports, and zero MCP bypasses or noise misinterpretation.

**Completion criterion**: All 7 replay prompts (RP-01 through RP-07) pass on live host hardware; only after live replay evidence is recorded may product acceptance advance beyond `NOT_PROVED`.
