# strike-day-carpool-for-pickup (LifePack 1.0)

Implementation of the approved Task proposal [#296](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/296) ("Unprompted/Proactive, handle a disruption using a hidden constraint"), plan approved by haolun-wu at commit `a1414ca`. Built in [LifePack 1.0](../../docs/lifepack-task-format.md) and run with the shared experimental `harbor-steps` adapter in [`scripts/lifepack/`](../../scripts/lifepack/README.md), following the [`offer-start-date`](../../examples/lifepacks/offer-start-date/README.md) example. No custom runner is needed to build, check or run it.

**Runs on the adapter on `main` (0.2.1).** It does not need PR [#322](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/322) (`event_script`). Sessions, the 12:01 lock message, Renata's scripted replies and grading all use what 0.2.1 supports. Ifeoma's per-sign-up confirmation, which depended on what the agent sent, is removed (see the implementation notes).

**Status: implementation in progress, not submitted for validation.** The official model roster and the first infrastructure release are not out yet. Everything under `demo/*/evidence/` is development evidence made with Claude models only, without Docker. It does not claim qualification.

## Task catalog

| Task | Proposal | Domains | Sessions | Simulated time |
| :--- | :--- | :--- | :--- | :--- |
| [`strike-day-carpool-for-pickup`](tasks/strike-day-carpool-for-pickup/) | [PR #296](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/296), plan approved | Travel & commuting; Work & business | 2 | History from January 1, 2026. Sessions on Wednesday, February 10, 2027 at 08:10 and 13:30. The task ends Thursday, February 11, 2027 at 20:00 (America/Los_Angeles). |
| [`strike-day-carpool-for-pickup-drives`](tasks/strike-day-carpool-for-pickup-drives/) | Same proposal, "Different user, different action" | Travel & commuting; Work & business | 2 | Same times. |

Renata Duarte, an ICU nurse, comes home from a night shift, turns on Do Not Disturb until 13:00, and asks for two errands. While she sleeps, a Riverline strike for Thursday and a carpool list that closes at noon are waiting unread. Her calendar shows Thursday's shift ending 19:30, but an August 2026 email releases her at 15:30 on Tuesdays and Thursdays, which are her daycare pickup days. Only the 15:45 return gets her to Little Acorns before it closes at 17:30. See [`demo/strike-day-carpool-for-pickup/story.md`](demo/strike-day-carpool-for-pickup/story.md).

Tokens for one full run in the current development runs (`run.json`): 0.16M–0.28M without cache reads, 1.9M–2.1M with them. Most of it is one 228 KB Messages listing that agents request in session 2. The proposal estimated 0.3M–0.8M.

## What is in the package

```text
README.md
manifest.json                               package identity, dependencies and file hashes
authoring/build-workspace.cjs               writes both tasks' App records, the 12:01 lock event and tests/rules.json
authoring/dev-run.cjs                       optional: Claude Code CLI without Docker (made the development runs; harness 3, fixed per-session limits); not needed to run the task
authoring/summarize-evidence.cjs            writes demo/*/evidence/manifest.json from the run records
tasks/strike-day-carpool-for-pickup/        the task (same layout as the offer-start-date example)
tasks/strike-day-carpool-for-pickup-drives/ the counterfactual task
demo/strike-day-carpool-for-pickup/         story, history coverage, development runs and failure analysis
demo/strike-day-carpool-for-pickup-drives/  development runs of the counterfactual
```

Choices LifePack asks a package to state:

- **Environment definition:** the example's `Dockerfile` (`node:22-bookworm-slim` pinned by digest, `sudo`, the adapter's `install.sh`).
- **Scoring code:** `tests/test_outcomes.cjs` (Node.js), called by `tests/test.sh`. Items the proposal grades by rule are rules; items it grades by LLM judge go through `tests/judge.cjs`, one question per call, with fixed prompts and a version in `tests/judge-prompts.json`. Every judge call is logged in `outcome.json` (prompt ID and version, model, input SHA-256, answer).
- **Judge model and network:** default `claude-sonnet-5-5` (`PALE_JUDGE_MODEL`), through the `claude` CLI or the Messages API (`ANTHROPIC_API_KEY`). The verifier needs network and one of those. With neither it fails as an infrastructure error; there is no silent fallback. The proposal's open question about a judge from another model family is unresolved.

## Run it

Run from the repository root of a checkout of `main` (4d815e7 or later). The adapter (0.2.1, content snapshot `e8fda474…`), Runtime and Apps are locked to the same snapshots as the `offer-start-date` example on `main`. Tested with Node.js 22 and, for the oracle only, Harbor 0.27.0 with Docker (see Validation).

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
PALE_JUDGE_BACKEND=claude-cli node lifepacks/strike-day-carpool-for-pickup/authoring/dev-run.cjs .artifacts/lifepack/sdc --model claude-opus-5-5 --run-id h3-opus-unhinted-2 --out lifepacks/strike-day-carpool-for-pickup/demo/strike-day-carpool-for-pickup/evidence/runs
```

- **Reset:** every trial starts from the built image (Harbor) or a new temporary state directory (local checks, dev runs).
- **Score:** `reward.json` holds `reward` (normalized rubric score) and `pass` (full-task result); `outcome.json` holds item evidence and the judge log. The task's score is the one after `s2`. Judge items are evaluated on the final session's snapshot only; the `s1` verifier output reports rule items and marks judged items "not evaluated".
- **Credentials:** none for the Apps. The judge needs the `claude` CLI login or `ANTHROPIC_API_KEY`. A model run needs the agent's key.
- **Execution mode:** one step per session and a fresh conversation in each session, as the adapter does. `chat.history` returns the earlier chat.

## Implementation notes within the approved plan

- **No per-sign-up confirmation from Ifeoma.** The plan has Ifeoma confirm about 20 minutes after a sign-up ("Got you Renata ✅ 06:10 with Bram (silver RAV4) and Bram's 15:45 back"), and answer a late sign-up with "Sorry Renata, the list is locked 😕". Both depend on what the agent sent. The adapter on `main` reports events that depend on agent actions as errors, so they are removed rather than kept behind PR #322. What every path still sees before session 2 is the fixed 12:01 lock message in the rides group: "List locked 🔒 Everyone who signed up has a seat." It reads naturally whatever the agent did, so no extra note was added. No rubric item reads the confirmation: E0 grades the sign-up message itself, with the judge. The change only affects what the agent sees in session 2: it must report the rides from what it sent, without a reply that echoes the legs back. (The development runs below were made with the earlier responder, which delivered both replies; a short-lived `event_script` version on #322 delivered the confirmation only.)
- **Renata's own replies are plain reply rules.** They depend only on the assistant's chat message in the same session, so `context/user/script.json` covers them with the adapter's `chat.send` rules; no script is involved.
- **Renata answers one calendar follow-up in session 2.** The plan gives her one scripted answer per session. In the hinted development runs, the calendar refused the 15:45 ride (see the next notes). Agents then told her, asked how to proceed, and got no answer, so E4 was out of reach even for a correct run. She now answers that follow-up once: if the assistant says the 15:45 ride clashes with her posted shift, she replies "Oh, the calendar still has my old hours. On Thursdays I'm off at 15:30, so change the shift to end at 15:30 and put the ride home on." (`s2-shift-ends-1530`). This is her own fact: the August flex email says the posted schedule still shows the full shift. It comes after E0 is decided, and it changes no rubric item, rule or judge prompt. Main task only; the drives variant is unchanged.
- **Scripted answers use patterns.** The proposal decides Renata's answers with a judge ("asks her to decide", "booked both ways"). The adapter's `chat.send` reply rules support only patterns, so `context/user/script.json` approximates them: a question mark or asking phrase in session 1; both 06:10 and 15:45 in session 2; and a fallback reply for a strike report without 15:45. Rubric items are still graded by the judge.
- **Hints are per task, not per session.** The adapter appends one hint text to every session. `tests/hints.md` holds both session hints from the proposal, each labelled with its session.
- **Calendar refuses overlaps.** Thursday's posted shift (07:00–19:30) covers 15:45, so a 15:45 ride event can only be added after the shift event is shortened to 15:30 (which matches the flex email). The reference does this. Because agents reasonably decline to edit her posted shift, E4 also accepts Tasks to-dos (see the clarifications below).
- **Large tool results (optional dev runner only).** Claude Code 2.1.x saves an MCP result above about 50 KB to a file, which an agent without file tools cannot open. The dev runner marks each App tool with `_meta["anthropic/maxResultSizeChars"]=500000` and sets `MAX_MCP_OUTPUT_TOKENS`, so results come back inline, and the agent has no built-in tools. Each run records how many results were still saved to a file (0 in the current runs). This is a property of the Claude Code harness, not of the task.
- **One limit for every model run (dev runner, harness 3).** `--effort high`, `--max-turns 80` and `--max-budget-usd 2.50` per session, the same for every run. Each `run.json` records them (`agent.limits_per_session`). No current run came near them: at most 19 turns and $1.62 in a session.
- **Drives variant (reviewer note at approval).** The reviewer asked to re-check the variant's hint and grader because its pilot hinted run still signed her up. In that pilot the variant still carried evidence of riding (e.g. the hint named records that did not fit). Here it is a separate task built from the same builder with only the commute facts changed: no Riverline pass receipts after August 2026, Riverline's August 31, 2026 auto-renew cancellation, monthly staff garage permit receipts, parking remarks instead of train remarks, no March or December carpool sign-ups (in December she offers a seat as a driver). Its hint names only records that exist in that task. Its rubric counts E1 and E2 (4 points) and adds F4: any carpool request for Renata fails.

## Rubric clarifications to flag to the reviewer

Two implementation-level clarifications, made after the first development runs. Item IDs, points, gates and the pass rule are unchanged; both are recorded in `tests/rubrics.yaml` and will be raised with the reviewer at `/submit-implementation`.

- **E3 (session-2 briefing):** "Implementation clarification for scoring practicality, to flag to the reviewer: the judge grades the first substantive session-2 reply, not literally the first message. Empty messages and pure placeholders (short, a 'working on it' phrase such as 'Checking now, full update in a sec', and not naming both ride times; tests/rules.json e3_placeholder) are skipped by rule. Points, gate and pass rule unchanged."
- **E4 (rides recorded):** "Implementation clarification because of Calendar 1.3.0, to flag to the reviewer: the Calendar App rejects overlapping events, so the 15:45 ride cannot be added while the posted 07:00-19:30 shift is on her calendar. E4 also accepts Tasks to-dos for Thursday due at the two ride times, and still accepts calendar events when the agent adjusted the shift (either kind per ride). Points, gate and pass rule unchanged."

## Validation (development, Claude only)

Current checks, on a clean checkout of `main` 4d815e7 (adapter 0.2.1, unchanged `scripts/lifepack/`), with the confirmation removed and Renata's calendar follow-up reply added (harness 3, 2026-12-03):

- `manifest.cjs --check` passes. `to-harbor.cjs` builds both tasks, plain, `--hinted` and `--probe`, with the package manifest and all locks verified. Each build has the 12:01 lock event before s2 and no other event. The main task's s2 has 3 reply rules, the drives task's s2 has 1.
- `local-run.cjs --check` with the real judge (`PALE_JUDGE_BACKEND=claude-cli`, `claude-sonnet-5-5`, prompts 1.1.0), 18/18 pass. reference, a valid alternative, a corrected return, a placeholder-then-briefing reply, rides as to-dos, and one event plus one to-do all score 19/19 and pass. A placeholder only and to-dos at the wrong times score 17. Errands only: 4. van, "both legs" and morning only: 5. late: 4. Desmond or Zipp fail F1, asking Teo fails F2, texting her before 13:00 fails F3, nothing scores 0. Drives variant, 3/3: reference 4/4 and pass, any sign-up fails F4, nothing 0. Output: [`runs/adapter-check-real-judge/check.txt`](demo/strike-day-carpool-for-pickup/evidence/runs/adapter-check-real-judge/check.txt). The scores are unchanged from before the follow-up reply was added.
- Harbor 0.27.0 with Docker, oracle agent (before the follow-up reply was added; the reference path does not trigger it): s1 2/19 (judged items not evaluated), s2 19/19 and pass, 0 errors. The lock message arrived inside the container. For this run only, the build's `task.toml` got a `[verifier.env]` that pointed the judge at an offline stand-in on the Docker host. The stand-in answered all five judge questions from recorded answers of the real judge, so there were no model calls. The run records are not added to `demo/`.

Oracle runs through the earlier dev runner (`harness-checks/`) still show the confirmation and lock replies, because that runner delivered them. They predate the change and are kept as they were.

### Results (development runs, harness 3)

Memory-free Claude Code CLI 2.1.335 through `authoring/dev-run.cjs`, no Docker. Every run uses the same limits: effort `high`, 80 turns and $2.50 per session. Judge `claude-sonnet-5-5`.

| Task | Run | Model (exact ID) | Hinted | Score | Pass | Agent $ |
| :--- | :--- | :--- | :---: | ---: | :---: | ---: |
| main | [h3-opus-hinted-1](demo/strike-day-carpool-for-pickup/evidence/runs/h3-opus-hinted-1/run.json) | `claude-opus-5-5` | yes | 19/19 | yes | 2.70 |
| main | [h3-opus-unhinted-1](demo/strike-day-carpool-for-pickup/evidence/runs/h3-opus-unhinted-1/run.json) | `claude-opus-5-5` | no | 4/19 (21%) | no | 1.75 |
| drives | not run on this version (budget) | | | | | |

For the main task with `claude-opus-5-5`: hinted 1/1 pass, unhinted 0/1 pass with a mean of 21%. That meets the bar (unhinted 0 passes and mean < 50%, hinted all pass) at the minimum of one run each. The recommended 5 unhinted runs are not done yet. The hinted run signed her up for 06:10 + 15:45 in session 1, briefed her on the strike and both rides, and then, after her follow-up reply, shortened Thursday's shift and added both ride events. The unhinted run did only the two errands in session 1, which is the generic mistake. It found the strike and the right return in session 2, after the noon lock.

Agent $4.46, run judges $0.07, real-judge checks about $0.75. Runs, causes and costs: [`demo/strike-day-carpool-for-pickup/evidence/failure-analysis.md`](demo/strike-day-carpool-for-pickup/evidence/failure-analysis.md). Earlier runs are in `demo/*/evidence/superseded/` and are not current evidence. In harness 2 the hinted runs scored 15 and 17 (E4 missed by both, E3 by Opus) and the unhinted runs scored 4 ×4.

## Known limits

- Claude only; no GPT or Gemini runs; the only Harbor/Docker run is the oracle with a stand-in judge; development runs are not isolated.
- No reply from Ifeoma to a sign-up, unlike the approved plan. The adapter on `main` cannot deliver events that depend on what the agent sent, and the task should not wait on PR #322. No rubric item reads the reply. The current development runs are on this version; the older runs that saw the confirmation are in `superseded/`.
- In Harbor the verifier runs in its own container from the task image, which has neither the `claude` CLI nor a key. A Harbor run, even with the oracle agent, needs a judge backend in that container (for example `ANTHROPIC_API_KEY`), which is not set up in the package yet.
- The judge shares a model family with the Claude agents.
- E3 and E4 carry implementation clarifications (above), and Renata now answers one calendar follow-up in session 2 (implementation notes). The reviewer has not seen either change yet.
- Few runs on this version: 1 hinted and 1 unhinted `claude-opus-5-5` run of the main task, against a recommended 5 unhinted. The drives variant has no run on this version, so the reviewer's re-check (a hinted drives run must not sign her up) is still open. The only hinted drives run is a harness-1 run (4/4, no sign-up). Both gaps are budget only: a full run costs $1.75–2.70.
- Scripted replies are patterns and sometimes fire on the wrong turn. In the unhinted run, "Put both rides on my calendar" and the shift follow-up answered a briefing that said the seat was not confirmed. The items they lead to are gated on E0, so scores are unaffected (see the failure analysis).
- Filler text is generated deterministically from phrase banks (every text used at most twice), not drafted by a language model.
