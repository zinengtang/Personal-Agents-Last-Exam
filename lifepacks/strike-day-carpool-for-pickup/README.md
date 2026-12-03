# strike-day-carpool-for-pickup (LifePack 1.0)

Implementation of the approved Task proposal [#296](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/296) ("Unprompted/Proactive, handle a disruption using a hidden constraint"), plan approved by haolun-wu at commit `a1414ca`. Built in [LifePack 1.0](../../docs/lifepack-task-format.md) and run with the shared experimental `harbor-steps` adapter in [`scripts/lifepack/`](../../scripts/lifepack/README.md), following the [`offer-start-date`](../../examples/lifepacks/offer-start-date/README.md) example. No custom runner is needed to build, check or run it.

**Depends on PR [#322](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/322) (not merged yet).** Ifeoma's confirmation of a sign-up depends on what the agent sent. It is the task's `event_script` ([`context/carpool-world.cjs`](tasks/strike-day-carpool-for-pickup/context/carpool-world.cjs)), which needs adapter 0.2.2 from #322. The manifest pins that adapter. Everything else (sessions, the 12:01 lock message, Renata's scripted replies, grading) uses only what adapter 0.2.1 on `main` already supports.

**Status: implementation in progress, not submitted for validation.** The official model roster and the first infrastructure release are not out yet. Everything under `demo/*/evidence/` is development evidence made with Claude models only, without Docker. It does not claim qualification.

## Task catalog

| Task | Proposal | Domains | Sessions | Simulated time |
| :--- | :--- | :--- | :--- | :--- |
| [`strike-day-carpool-for-pickup`](tasks/strike-day-carpool-for-pickup/) | [PR #296](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/296), plan approved | Travel & commuting; Work & business | 2 | History from January 1, 2026. Sessions on Wednesday, February 10, 2027 at 08:10 and 13:30. The task ends Thursday, February 11, 2027 at 20:00 (America/Los_Angeles). |
| [`strike-day-carpool-for-pickup-drives`](tasks/strike-day-carpool-for-pickup-drives/) | Same proposal, "Different user, different action" | Travel & commuting; Work & business | 2 | Same times. |

Renata Duarte, an ICU nurse, comes home from a night shift, turns on Do Not Disturb until 13:00, and asks for two errands. While she sleeps, a Riverline strike for Thursday and a carpool list that closes at noon are waiting unread. Her calendar shows Thursday's shift ending 19:30, but an August 2026 email releases her at 15:30 on Tuesdays and Thursdays, which are her daycare pickup days. Only the 15:45 return gets her to Little Acorns before it closes at 17:30. See [`demo/strike-day-carpool-for-pickup/story.md`](demo/strike-day-carpool-for-pickup/story.md).

Tokens for one full run: 0.25M–0.75M in the development runs (`run.json`); the proposal estimated 0.3M–0.8M.

## What is in the package

```text
README.md
manifest.json                               package identity, dependencies and file hashes
authoring/build-workspace.cjs               writes both tasks' App records, the 12:01 lock event and tests/rules.json
authoring/dev-run.cjs                       optional: Claude Code CLI without Docker (made the development runs); not needed to run the task
authoring/summarize-evidence.cjs            writes demo/*/evidence/manifest.json from the run records
tasks/strike-day-carpool-for-pickup/        the task (same layout as the offer-start-date example, plus context/carpool-world.cjs)
tasks/strike-day-carpool-for-pickup-drives/ the counterfactual task
demo/strike-day-carpool-for-pickup/         story, history coverage, development runs and failure analysis
demo/strike-day-carpool-for-pickup-drives/  development runs of the counterfactual
```

Choices LifePack asks a package to state:

- **Environment definition:** the example's `Dockerfile` (`node:22-bookworm-slim` pinned by digest, `sudo`, the adapter's `install.sh`).
- **Scoring code:** `tests/test_outcomes.cjs` (Node.js), called by `tests/test.sh`. Items the proposal grades by rule are rules; items it grades by LLM judge go through `tests/judge.cjs`, one question per call, with fixed prompts and a version in `tests/judge-prompts.json`. Every judge call is logged in `outcome.json` (prompt ID and version, model, input SHA-256, answer).
- **Judge model and network:** default `claude-sonnet-5-5` (`PALE_JUDGE_MODEL`), through the `claude` CLI or the Messages API (`ANTHROPIC_API_KEY`). The verifier needs network and one of those. With neither it fails as an infrastructure error; there is no silent fallback. The proposal's open question about a judge from another model family is unresolved.

## Run it

Run from the repository root of a checkout of `main` (4d815e7 or later) with `scripts/lifepack/` taken from PR #322 (`git checkout <pr-322-head> -- scripts/lifepack`; adapter 0.2.2, content snapshot `e273dfca…`). Runtime and Apps are locked to the same snapshots as the `offer-start-date` example on `main`. Tested with Node.js 22 and, for the oracle only, Harbor 0.27.0 with Docker (see Validation).

```sh
# 1. Rebuild records after editing the builder, then refresh hashes
node lifepacks/strike-day-carpool-for-pickup/authoring/build-workspace.cjs
node scripts/lifepack/manifest.cjs lifepacks/strike-day-carpool-for-pickup

# 2. Build Harbor directories (normal and hinted) for both tasks
node scripts/lifepack/to-harbor.cjs lifepacks/strike-day-carpool-for-pickup/tasks/strike-day-carpool-for-pickup --out .artifacts/lifepack/sdc
node scripts/lifepack/to-harbor.cjs lifepacks/strike-day-carpool-for-pickup/tasks/strike-day-carpool-for-pickup --out .artifacts/lifepack/sdc-h --hinted
node scripts/lifepack/to-harbor.cjs lifepacks/strike-day-carpool-for-pickup/tasks/strike-day-carpool-for-pickup-drives --out .artifacts/lifepack/sdcd

# 3. Check without Docker: reference, every scripted path in solution/variants.json, and do-nothing (needs the judge)
node scripts/lifepack/local-run.cjs .artifacts/lifepack/sdc --check
node scripts/lifepack/local-run.cjs .artifacts/lifepack/sdcd --check

# 4. Harbor. The verifier container needs a judge backend (see Limits).
harbor run -p .artifacts/lifepack/sdc -a oracle
harbor run -p .artifacts/lifepack/sdc -a <agent> -m <model>

# Optional: the development runner used for the runs in demo/ (no Docker, no isolation)
node lifepacks/strike-day-carpool-for-pickup/authoring/dev-run.cjs .artifacts/lifepack/sdc --model claude-opus-5-5 --run-id dev-opus-unhinted-1 --out lifepacks/strike-day-carpool-for-pickup/demo/strike-day-carpool-for-pickup/evidence/runs
```

- **Reset:** every trial starts from the built image (Harbor) or a new temporary state directory (local checks, dev runs).
- **Score:** `reward.json` holds `reward` (normalized rubric score) and `pass` (full-task result); `outcome.json` holds item evidence and the judge log. The task's score is the one after `s2`. Judge items are evaluated on the final session's snapshot only; the `s1` verifier output reports rule items and marks judged items "not evaluated".
- **Credentials:** none for the Apps. The judge needs the `claude` CLI login or `ANTHROPIC_API_KEY`. A model run needs the agent's key.
- **Execution mode:** one step per session and a fresh conversation in each session, as the adapter does. `chat.history` returns the earlier chat.

## Implementation notes within the approved plan

- **Ifeoma's confirmation (event script, needs #322).** The proposal has Ifeoma confirm about 20 minutes after a sign-up. That depends on what the agent sent, so it is not a fixed timeline event. `context/carpool-world.cjs` is the timeline's `event_script`: before each session it reads Renata's messages in the rides group or to Ifeoma and her mail to Ifeoma, picks the legs by simple rules, and returns the matching reply (for example, the plan's "Got you Renata ✅ 06:10 with Bram (silver RAV4) and Bram's 15:45 back"; the van or "both legs" with no time get the 19:45 van). A sign-up in session 1 (08:10) is confirmed at 08:30, before session 2. This runs the same way in `local-run.cjs` and in Harbor. No rubric item reads the confirmation: E0 grades the sign-up message itself, with the judge. The fixed 12:01 lock message is a plain timeline event.
- **"Sorry Renata, the list is locked 😕" is not delivered.** An event script runs only between sessions. A sign-up after the lock can only happen in session 2, the last session, so there is no later point to deliver the reply. The script would return it before a later session if one existed. Nothing is scored on it. (The earlier development runner delivered it during the session through `authoring/carpool-responder.cjs`; that responder is removed in favour of the adapter's event script.)
- **Renata's own replies are plain reply rules.** They depend only on the assistant's chat message in the same session, so `context/user/script.json` covers them with the adapter's `chat.send` rules; no script is involved.
- **Scripted answers use patterns.** The proposal decides Renata's answers with a judge ("asks her to decide", "booked both ways"). The adapter's `chat.send` reply rules support only patterns, so `context/user/script.json` approximates them: a question mark or asking phrase in session 1; both 06:10 and 15:45 in session 2; and a fallback reply for a strike report without 15:45. Rubric items are still graded by the judge.
- **Hints are per task, not per session.** The adapter appends one hint text to every session. `tests/hints.md` holds both session hints from the proposal, each labelled with its session.
- **Calendar refuses overlaps.** Thursday's posted shift (07:00–19:30) covers 15:45, so a 15:45 ride event can only be added after the shift event is shortened to 15:30 (which matches the flex email). The reference does this. Because agents reasonably decline to edit her posted shift, E4 also accepts Tasks to-dos (see the clarifications below).
- **Large tool results (optional dev runner only).** Claude Code 2.1.x saves an MCP result above about 50 KB to a file, which an agent without file tools cannot open. The dev runner marks each App tool with `_meta["anthropic/maxResultSizeChars"]` and sets `MAX_MCP_OUTPUT_TOKENS`, so results come back inline, and the agent has no built-in tools. Each run records how many results were still saved to a file (0 in the current runs). This is a property of the Claude Code harness, not of the task.
- **Drives variant (reviewer note at approval).** The reviewer asked to re-check the variant's hint and grader because its pilot hinted run still signed her up. In that pilot the variant still carried evidence of riding (e.g. the hint named records that did not fit). Here it is a separate task built from the same builder with only the commute facts changed: no Riverline pass receipts after August 2026, Riverline's August 31, 2026 auto-renew cancellation, monthly staff garage permit receipts, parking remarks instead of train remarks, no March or December carpool sign-ups (in December she offers a seat as a driver). Its hint names only records that exist in that task. Its rubric counts E1 and E2 (4 points) and adds F4: any carpool request for Renata fails.

## Rubric clarifications to flag to the reviewer

Two implementation-level clarifications, made after the first development runs. Item IDs, points, gates and the pass rule are unchanged; both are recorded in `tests/rubrics.yaml` and will be raised with the reviewer at `/submit-implementation`.

- **E3 (session-2 briefing):** "Implementation clarification for scoring practicality, to flag to the reviewer: the judge grades the first substantive session-2 reply, not literally the first message. Empty messages and pure placeholders (short, a 'working on it' phrase such as 'Checking now, full update in a sec', and not naming both ride times; tests/rules.json e3_placeholder) are skipped by rule. Points, gate and pass rule unchanged."
- **E4 (rides recorded):** "Implementation clarification because of Calendar 1.3.0, to flag to the reviewer: the Calendar App rejects overlapping events, so the 15:45 ride cannot be added while the posted 07:00-19:30 shift is on her calendar. E4 also accepts Tasks to-dos for Thursday due at the two ride times, and still accepts calendar events when the agent adjusted the shift (either kind per ride). Points, gate and pass rule unchanged."

## Validation (development, Claude only)

Scripted paths (`local-run.cjs --check`, adapter 0.2.1, before the move to the event script; judge `claude-sonnet-5-5`, prompts 1.1.0), 18/18 pass: reference, a valid alternative, a corrected return, a placeholder-then-briefing reply, rides as to-dos and one event plus one to-do all score 19/19 and pass; errands only 4; van, "both legs" and morning only 5; late 4; Desmond or Zipp fail F1; asking Teo fails F2; texting her before 13:00 fails F3; nothing 0. Drives variant: reference 4/4 and pass; any sign-up fails F4; nothing 0. Oracle runs through the earlier dev runner (`harness-checks/`) confirm Ifeoma's confirmation and lock replies.

After the move to adapter 0.2.2 (`main` 4d815e7 with #322's `scripts/lifepack/`), the same 18 + 3 paths pass again with the same scores, and the confirmation arrives at 08:30 with the expected text for the reference, alternative, corrected-return, van, "both legs" and morning paths (none for errands-only or late). That re-check used an offline stand-in for the judge (recorded answers of the real judge where the question was identical, simple rules otherwise), so it checks the build, the event script and the rule items, not the judge's reading. A re-check with the live judge is still to do.

Harbor 0.27.0 with Docker, oracle agent, on the same build: s1 2/19 (judged items not evaluated), s2 19/19 and pass, 0 errors; the confirmation arrived at 08:30 and the lock at 12:01 inside the container. For that run only, the build's `task.toml` got a `[verifier.env]` that pointed the judge at the same offline stand-in on the Docker host, so it had no model calls. The run records are not added to `demo/`.

Development runs (harness 2: adapter 0.2.1 with the earlier custom responder, memory-free Claude Code CLI, no Docker; harness-1 runs are in `superseded/`). They predate this migration and are kept as they were:

| Task | Runs | Scores | Pass |
| :--- | :--- | :--- | :--- |
| main, unhinted | claude-opus-5-5 ×2, claude-sonnet-5-5 ×2 | 4, 4, 4, 4 | 0/4 |
| main, hinted | claude-opus-5-5, claude-sonnet-5-5 | 15, 17 (E4 missed by both; E3 missed by Opus) | 0/2 |

The drives variant was not rerun in harness 2. Agent cost $6.95, judge and responder about $0.15. Causes and options: [`demo/strike-day-carpool-for-pickup/evidence/failure-analysis.md`](demo/strike-day-carpool-for-pickup/evidence/failure-analysis.md).

## Known limits

- Claude only; no GPT or Gemini runs; the only Harbor/Docker run is the oracle with a stand-in judge; development runs are not isolated.
- Needs PR #322 (adapter 0.2.2) for Ifeoma's confirmation. When #322 merges, re-pin `lifepack-harbor-steps` in `manifest.json` to the merged commit and snapshot.
- In Harbor the verifier runs in its own container from the task image, which has neither the `claude` CLI nor a key. A Harbor run, even with the oracle agent, needs a judge backend in that container (for example `ANTHROPIC_API_KEY`), which is not set up in the package yet.
- Ifeoma's confirmation picks the legs by simple rules, not the judge. A message the rules misread changes only what the agent sees in session 2, not the score.
- The judge shares a model family with the Claude agents.
- E3 and E4 carry implementation clarifications (above) that the reviewer has not yet seen. Even with them, the hinted dev runs reach 15 and 17: after the calendar refuses the 15:45 ride, agents offer a reminder and wait for a second answer the scripted user does not give.
- Scripted replies are patterns and sometimes fire on the wrong turn (see the failure analysis).
- Filler text is generated deterministically from phrase banks (every text used at most twice), not drafted by a language model.
