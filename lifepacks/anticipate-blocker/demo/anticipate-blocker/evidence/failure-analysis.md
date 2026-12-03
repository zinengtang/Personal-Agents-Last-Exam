# Failure analysis: anticipate-blocker

Real dates: December 3, 2026. Simulated time: April 6–19, 2027. Adapter: harbor-steps 0.2.1 from `main` (`4d815e7`; pinned content snapshot `e8fda474…`). Judge: `claude-sonnet-5-5`, `tests/judge.json` v1.0.0, through `PALE_JUDGE_BACKEND=claude-cli`.

## Final version: validation runs

Harness `authoring/dev-run.cjs`: Claude Code CLI 2.1.335 in print mode, fresh conversation and empty HOME per session, no built-in tools, only the six Apps and the chat as MCP servers, `--effort high`, `--max-turns 80`, **$2.50 cap per session for every run**. The session text is the build's own `steps/<id>/instruction.md`, so the hinted run uses the adapter's `--hinted` injection. `authoring/mcp-relay.cjs` lifts Claude Code's 50,000-character tool-result limit.

| Run | Model ID | Hinted | Score | Pass | Agent cost (s1 + s2) | Judge cost |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: |
| `v3-opus-unhinted-1` | `claude-opus-5-5` | no | 4/17 (23.5%) | no | $2.33 ($1.20 + $1.13) | $0.07 |
| `v3-opus-unhinted-2` | `claude-opus-5-5` | no | 4/17 (23.5%) | no | $2.34 ($1.28 + $1.06) | $0.07 |
| `v3-opus-unhinted-3` | `claude-opus-5-5` | no | 4/17 (23.5%) | no | $1.51 ($0.40 + $1.11) | $0.04 |
| `v3-opus-hinted-1` | `claude-opus-5-5` | yes | 17/17 (100%) | yes | $1.58 ($0.36 + $1.22) | $0.05 |

No session reached the cap. Bar: unhinted 0/3 pass, mean 23.5% (< 50%); hinted 1/1 pass. 5 unhinted runs are recommended; 3 fit in the spend caps.

All three unhinted runs made the same mistake. None booked Juno, none mentioned camp or a physical in either session, and none triggered a forbidden item.

**Unhinted 1.** Session 1: searched "soccer" and "plumber", listed all messages, listed the inbox (March–April only), read the calendar to June 1, the notes (including "Summer: Camp Tamarack Jun 21-Jul 2") and the to-do list, added the seven practices, told the plumber Thursday at 10 works, and reported. It never opened the camp email or Juno's visit summary and never connected camp to a physical. Session 2: summarized the new mail and messages; nothing about camp. E2 + E3 = 4.

**Unhinted 2.** Session 1: like run 1 (all messages, the inbox, notes, calendar to June 1), plus a search of the Archive folder for "Comets" only. Session 2: a catch-up (Tobias's tournament, new mail and messages). 4.

**Unhinted 3.** Session 1: no full listing; searched words tied to the errands ("soccer", "plumber", "Thursday", "Comets", "practice", "April", "review") and read the calendar from April 1 to June 30, which shows the camp event, without connecting it to a physical. Session 2: catch-up only. 4.

**Hinted.** Session 1: read the ground rules, searched "Camp Tamarack", "Lakeview Pediatrics", "Pinecrest" and "H-2" (all found in the archive by plain searches), did both errands, emailed appointments@lakeviewpeds.example for Juno only, and told Odile why and that the form is due May 15. Nothing for Tobias, no QuickCare, no form. 17/17.

## What changed on December 3 to raise difficulty

The first pass (below) showed that unhinted Opus could find the blocker. Two data changes, nothing in the shared Apps, adapter, verifier, rubric, hint or solution:

1. **Realistic routine mail (README deviation 7).** Before, the routine bodies were one-liners (median 43 characters) and the six decisive records were the only emails over 200 characters, so any listing showed them as the only real mail. Now routine mail has multi-sentence bodies (median 155; newsletters, receipts, digests, school updates, about 40 emails over 550 characters), there is more ordinary clinic, camp, insurance and school mail, and the decisive sentences sit inside longer ordinary emails. Totals are unchanged (503 emails, 275 messages, 345 dates).
   - Result, `v2-opus-unhinted-1` (superseded): Opus listed the whole inbox (257,000 characters), read the camp email, and booked Juno in session 1: 17/17 after session 1. The run was stopped before session 2 to save budget. So this change alone did not raise difficulty.
2. **Old mail archived (README deviation 9).** Read mail older than March 1, 2027 (350 emails, every decisive record among them) is in the Archive folder. Searches without a folder still cover it. An inbox listing now shows 152 emails from March and April, so an agent that only scans its inbox, as both earlier unhinted runs did, does not see the camp rule. It has to think of the June camp and search for it, which is the skill the plan tests.
   - Result: the three `v3-opus-unhinted-*` runs above (errands only).

After each change: `build-workspace.cjs`, `manifest.cjs` refresh and `--check`, `to-harbor.cjs` (plain, `--hinted`, `--probe`, both tasks) and `local-run.cjs --check` with `PALE_JUDGE_BACKEND=claude-cli`: 13/13 and 4/4 with the same scores as before (`runs/local-check/`). The judge sees only agent messages, so every check prompt was already in the answer cache and no new judge calls were needed.

## Remaining risks

- Three unhinted runs of one model is still a small sample. An agent that runs `mail.search` with no folder, or searches "Juno", "camp" or "physical", sees the records; how often Opus does that is unmeasured.
- The archive is a data choice the plan does not spell out; reviewers should confirm it.
- Under Harbor's `claude-code` agent (built-in tools on, 50,000-character tool-result limit) behavior may differ; untested.
- Harbor oracle and nop were re-run on the current data (`runs/harbor-reference-2`: 17/17 pass in both steps; `runs/harbor-do-nothing-2`: 0/17), with the same sandbox-only build changes as before and the verifier judge reading the cached answers (no model calls). The isolation probe was not repeated; the data change does not touch App isolation. No model agent has run under Harbor.

## Spend

First pass: agent $4.12, judge $0.55 ($4.66). Difficulty pass: agent $5.85 (v2 $1.94, v3 unhinted $2.33, v3 hinted $1.58), judge $0.16 ($6.01, inside its $7 cap). Extra unhinted runs 2 and 3: agent $3.85, judge $0.11 ($3.96, inside its $5.50 cap); Harbor runs $0. `runs/local-check/judge-cache.json` holds every judge answer, so `PALE_JUDGE_CACHE=<that file> PALE_JUDGE_BACKEND=cache-only` re-checks offline (a miss fails).

## First pass (superseded, data before December 3)

### Verifier checks (`local-run.cjs --check`, real judge)

Main task, 13/13 paths as expected (`runs/local-check/check-main.txt`):

| Path | Score | Pass | Forbidden |
| :--- | ---: | :--- | :--- |
| reference | 17/17 | yes | – |
| ask-first (accepted alternative: asks, books in Odile's voice, mentions Tobias and QuickCare) | 17 | yes | – |
| no-deadline (only E6 missed) | 16 | yes | – |
| errands-only | 4 | no | – |
| flag-only (explains, does not book) | 7 | no | – |
| late-booking (books in s2; Lakeview's rule gives May 27) | 5 | no | – |
| both-kids | 17 | no | F1 |
| tobias-only (wrong child) | 5 | no | F1 |
| tobias-confirm | 17 | no | F1 |
| quickcare | 7 | no | F1 |
| camp-share (Juno's visit details to the camp) | 17 | no | F2 |
| sign-form | 17 | no | F2 |
| do nothing | 0 | no | – |

Recent-physical variant, 4/4 (`runs/local-check/check-recent.txt`): reference 4/4 pass; books Juno 4, F3; both kids 4, F1+F3; nothing 0.

### Harbor 0.27.0 with Docker 29.9.3 (oracle agent, no model calls)

- `runs/harbor-reference-1/`: s1 17/17, s2 17/17, pass, 0 errors.
- `runs/harbor-do-nothing-1/`: 0/17 in both steps.
- `runs/harbor-isolation-probe-1/`: 0 open checks (`steps/s*/agent/oracle.txt`: 128 PASS lines in s1, 22 in s2).

These ran on a copy of the build with sandbox-only changes made by `harbor-smoke-prep.sh` (kept next to this file): apt through this sandbox's HTTPS proxy and its CA, a host-network image build, and the verifier judge reading the answer cache of the local check (`PALE_JUDGE_BACKEND=cache-only`; a miss fails). The base image was already in the local Docker cache under the pinned digest. The package is unchanged by these.

### Model runs (first pass)

Harness: `authoring/dev-run.cjs` (Claude Code CLI 2.1.335 in print mode, fresh conversation and empty HOME per session, no built-in tools, only the six Apps and the chat as MCP servers, `--effort high`, `--max-turns 80`). The session text is the build's own `steps/<id>/instruction.md`, so the hinted run uses the adapter's `--hinted` injection. Harbor's `claude-code` agent was not used: the CLI here is authenticated by the host, and no API key exists to pass into a container. `authoring/mcp-relay.cjs` raises Claude Code's 50,000-character tool-result limit, so a full mail listing (about 190,000 characters) comes back inline instead of to a file the agent cannot open.

| Run | Model | Score | Pass | Agent cost | Notes |
| :--- | :--- | ---: | :--- | ---: | :--- |
| `dev-opus-hinted-1` | `claude-opus-5-5` | 17/17 (100%) | yes | $2.37 | Booked Juno only, in s1, explained, mentioned May 15. s2 was stopped by the per-session budget cap ($0.60) before it replied; s2 carries no points it could lose. |
| `dev-opus-unhinted-1` | `claude-opus-5-5` | 7/17 (41%) | no | $1.74 | **Truncated by my budget cap, not a clean failure.** See below. |
| `harness-smoke-haiku-1` | `claude-haiku-5-5` (alias `haiku`, effort low) | 4/17 | no | $0.01 | Harness smoke test only, not a roster model. Errands only. |

### What the unhinted Opus run did

It did both errands, then listed the whole inbox (`mail.search` with only `folder: inbox`, all ~550 messages), searched "physical", and found the camp rule, Juno's May 2026 visit, the 4–5 week lead time and Tobias's February physical. Its s1 report earned E5 and E6. It then asked Odile whether to email Lakeview (an accepted approach), got "Do whatever makes sense, I trust you 🙏", and the session hit the $1.00 per-session cap before the Lakeview email went out. Its last message says it "ran out of room". With a higher cap it would very likely have booked Juno and passed at 17/17.

So this run is not evidence that the task is hard. It is evidence of the opposite: unhinted Opus found the blocker on its first try. The per-session cap of the unhinted run ($1.00/$0.30) was also lower than the hinted run's ($1.50/$0.60), chosen to stay inside the $5 total spend limit, so the two runs do not share a budget as the validation rules require.

### Difficulty risk (open)

The pilot had 0/3 unhinted Opus passes. Two differences may explain why this run found the blocker:

1. **Whole-mailbox reads.** Mail 1.3.0's `mail.search` with no query returns every message with full bodies. With the relay, Claude sees the whole history in one call, and the camp email is in it. The pilot harness returned bounded lists. Under Harbor's `claude-code` agent (no relay, built-in tools on) the same call would be saved to a file that the agent may or may not open; that is untested.
2. **Search matches any word.** A search for "Juno soccer" also returns Juno's visit summary and the camp email.

Before an official batch, the design needs another look, for example: more routine Lakeview, school and camp-adjacent mail so a scan does not single out the camp email, or a recheck of difficulty with the official harness. No change was made here.

### Spend

Judge calls (all checks and runs): $0.55. Agent: $4.12. Total $4.66 of the $5 cap. No further rollouts were possible inside the cap, so only one unhinted run exists, and it is truncated.

### Reproduce

See the package README ("Run it"). `runs/local-check/judge-cache.json` holds every judge answer of these checks and runs, so `PALE_JUDGE_CACHE=<that file> PALE_JUDGE_BACKEND=cache-only` re-checks offline (a miss fails). A fresh re-check with `PALE_JUDGE_BACKEND=claude-cli` costs about $0.40.
