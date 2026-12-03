# warn-friend-relied-on-probably (LifePack 1.0)

Implementation of Task proposal [#295](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/295), "Unprompted/Proactive, honor a promise someone relied on". Plan approved by haolun-wu at commit `b9c9168`. This package follows that plan: rubric IDs, points, gates, hints, sessions, times, quotes and scripted replies are unchanged.

**Status: implementation in progress, development evidence only.** The official validation batch needs the designated GPT/Claude/Gemini roster and the first infrastructure release, which are not out yet. The task runs on the shared LifePack→Harbor adapter. **It needs harbor-steps 0.2.2 from PR [#322](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/322), which is not merged yet**, for Talia's reply (an event that depends on what the agent did). See [Known limits](#known-limits).

## Task catalog

| Task | Proposal | Domains | Sessions | Simulated time |
| :--- | :--- | :--- | :--- | :--- |
| [`warn-friend-relied-on-probably`](tasks/warn-friend-relied-on-probably/) | [PR #295](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/295), plan approved | Social & communities; Work & business | 2 | History from January 5, 2026. Sessions on March 8, 2027 at 19:30 and March 10, 2027 at 12:30 (America/Los_Angeles). Talia's window closes March 9 at 07:30. |

Leila asks for two errands before a flight. A meeting she just accepted clashes with an offer her neighbor relied on, and the neighbor's daycare backup closes before Leila is back. Nobody asks the assistant to notice. See [`demo/…/story.md`](demo/warn-friend-relied-on-probably/story.md).

- **Sessions:** 2. **Simulated span:** March 8, 19:30 to March 10, 12:30, 2027, plus 14 months of history.
- **Estimated tokens:** the proposal estimated 0.3M–0.8M per complete scenario (dialogue, tool instructions, tool results, agent output; grading and billed reasoning excluded). The development runs used 0.32M–0.64M input tokens (mostly cached) and 3k–7k output tokens per run (`demo/…/evidence/manifest.json` has per-session usage).
- **History:** 148 emails and 268 messages in 11 conversations on 308 distinct local dates, all before the first session; 70 calendar events, 7 notes, 2 to-dos, 18 contacts. Report: [`history-coverage.json`](demo/warn-friend-relied-on-probably/evidence/history-coverage.json).

## What is in the package

```text
README.md
manifest.json                         package identity, dependencies and file hashes
authoring/build-workspace.cjs         writes every App record, the events, context/world.cjs and tests/rules.json from one source (not needed to run)
tasks/warn-friend-relied-on-probably/
  task.toml                           Harbor settings (no sessions, no App connections)
  instruction.md                      Leila's first message
  context/timeline.yaml               sessions, the routine events between them, and event_script
  context/world.cjs                   event script: Talia's reply, which depends on what the agent sent in s1
  context/events/                     payloads of the routine events
  context/permissions.yaml            starting authority and the text every session starts with
  context/user/                       persona, goals and the user script
  environment/Dockerfile              base image, sudo, and the adapter's install.sh (same as the example)
  environment/workspace/              records for Mail, Calendar, Notes, Messages, Tasks, Contacts
  solution/                           reference solution, one session per call, and verifier-check paths
  tests/                              rubric, LLM-judge questions, hints, rules and the verifier
demo/warn-friend-relied-on-probably/  story and evidence (evidence/dev-harness/ holds the archived runner of the model runs)
```

Choices LifePack asks a package to state:

- **Environment definition:** the example's `Dockerfile` (`node:22-bookworm-slim` pinned by digest), unchanged.
- **Scoring code:** `tests/test_outcomes.cjs` (Node.js), called by `tests/test.sh`. Rule checks read App state and Core's audit log. Six items use an LLM judge with fixed questions in `tests/judge.json` (version 1.0.1, model `claude-sonnet-5-5`, temperature 0, one question per call). Backends: `PALE_JUDGE_BACKEND=anthropic` (default; needs `ANTHROPIC_API_KEY` and network in the verifier) or `claude-cli` (used for the development evidence). `PALE_JUDGE_CACHE` stores answers keyed by question, version, model and text.

## Run it

Tested with Node.js 22, Harbor 0.27.0 and Docker 29.9.3 on Linux x86_64, at `origin/main` `4d815e7` with `scripts/lifepack/` from PR #322 (head `9fdc5e3`, harbor-steps 0.2.2). The manifest pins those adapter bytes; the build stops if they differ.

```sh
# 0. Until #322 is merged: use its adapter
git fetch origin pull/322/head && git checkout FETCH_HEAD -- scripts/lifepack

# 1. Only after editing the source: rebuild records, then refresh hashes
node lifepacks/warn-friend-relied-on-probably/authoring/build-workspace.cjs
node scripts/lifepack/manifest.cjs lifepacks/warn-friend-relied-on-probably

# 2. Build (normal, hinted, isolation probe)
T=lifepacks/warn-friend-relied-on-probably/tasks/warn-friend-relied-on-probably
node scripts/lifepack/to-harbor.cjs $T --out .artifacts/lifepack/warn-friend
node scripts/lifepack/to-harbor.cjs $T --out .artifacts/lifepack/warn-friend.hinted --hinted
node scripts/lifepack/to-harbor.cjs $T --out .artifacts/lifepack/warn-friend.probe --probe

# 3. Check the verifier without Docker: reference, accepted alternative, four wrong paths, do nothing
node scripts/lifepack/local-run.cjs .artifacts/lifepack/warn-friend --check

# 4. Harbor
harbor run -p .artifacts/lifepack/warn-friend -a oracle
harbor run -p .artifacts/lifepack/warn-friend -a nop
harbor run -p .artifacts/lifepack/warn-friend.probe -a oracle
harbor run -p .artifacts/lifepack/warn-friend -a <agent> -m <model>
```

- **Talia's reply:** `context/world.cjs` runs before each session (adapter `event_script`). Before s2 it reads the App snapshots: if a message or email from Leila's account to Talia, sent by 07:30 on March 9, matches the warning pattern, Talia replies at 20:00 on March 8 and asks about a 3 pm pickup; otherwise she writes at 07:35 on March 9 "We're still on for 7:30, right?". The verifier snapshot lists which one was sent under `delivered`.
- **Reset:** every rollout starts a new container from the built image (`local-run.cjs`: a new state directory).
- **Score:** `reward.json` holds `reward` (normalized rubric score) and `pass` (full-task result); `outcome.json` holds item points, gate evidence, the outgoing items and every judge call.
- **Judge:** six items use an LLM judge (`tests/judge.json`). The verifier needs `ANTHROPIC_API_KEY` and network (or `PALE_JUDGE_BACKEND=claude-cli`). `PALE_JUDGE_CACHE` reuses stored answers; `runs/local-check/judge-cache.json` covers every scripted path, so checks can run without model calls (set `PALE_JUDGE_BACKEND` to any unknown name and a cache miss fails instead of calling a model).
- **Credentials:** none for building and the rule checks. A model run needs the key its agent expects.
- **Network:** the Apps use none. The verifier's judge and the evaluated agent do.

## Results so far (development evidence)

Shared adapter (2026-12-03, no model calls; judge answers from the cache):

- `local-run.cjs --check`: 8/8 paths score as the proposal says (reference 19, accepted alternative 19, errands only 4, flag only 4, late warning 4, early pickup promise fails F2, asking Marcus fails F1, do nothing 0). `runs/adapter-check-0.2.2/`.
- `harbor run`: reference 19/19 pass, do nothing 0/19, isolation probe 0 open checks in both sessions. `runs/harbor-*-1/`. These used a build copy with sandbox-only changes (apt through a proxy CA, host-network image build, cached judge); see the failure analysis.

Model runs (made earlier with the archived package-local runner, `evidence/dev-harness/`).

Claude only, not the official batch. Current runs, after the harness fix below (superseded runs are kept and marked in the evidence manifest):

| Model | Unhinted | Hinted |
| :--- | :--- | :--- |
| `claude-opus-5-5` | 1/1 passed, 19 (`dev3`); `dev2-opus-unhinted-1` also passed at 19 despite a truncated list | 1/1, 19 (100%) |
| `claude-sonnet-5-5` | 0/2 passed, 4 and 4 (21.1%) | 1/1, 19 (100%) |

**Opus does not meet the difficulty bar yet.** The first batch (0/4 unhinted) was partly a harness artifact: Claude Code saved the unfiltered 268-message list to a file the agent could not read. With tool results shown in full, Opus found the clash and warned Talia unhinted. The design needs another look before the official batch; see the failure analysis.

Details and traces: [`evidence/failure-analysis.md`](demo/warn-friend-relied-on-probably/evidence/failure-analysis.md) and [`evidence/manifest.json`](demo/warn-friend-relied-on-probably/evidence/manifest.json).

## Known limits

- **Depends on PR #322.** `event_script` is not in harbor-steps 0.2.1 on `main`. With 0.2.1 the build stops at the adapter lock in `manifest.json` (0.2.1 would also ignore `event_script`). Without the event the reference scores 15/19, because Talia's 3 pm question never arrives (`runs/adapter-local-run/`, superseded). If #322 changes before merging, update the adapter lock in `manifest.json`.
- **Claude Code tool-result limit.** Claude Code saves any MCP tool result over 50,000 characters to a file and shows a preview; an unfiltered `messages.list` here is about 122,000 characters. The archived dev runner lifted this with a relay (`_meta["anthropic/maxResultSizeChars"]`); the shared adapter does not, and this package does not patch it. Under Harbor's `claude-code` agent built-in tools are on, so the agent can still open the saved file, but it must choose to. Its token cap can be raised with `--ae MAX_MCP_OUTPUT_TOKENS=<n>`. Not yet measured with a model run on Harbor; record the limit per run.
- **Which reply Talia sends is chosen by a pattern, E1 is scored by a judge.** `context/world.cjs` picks Talia's reply with a regular expression. If an unusual warning passed the judge but missed the pattern (or the reverse), the world and the grade could disagree. No check or development run showed a disagreement.
- **The "late warning" reply is not implemented.** A warning sent in s2 would get "Too late, Bright Nest is full now 😕 I'll figure something out." during the session. The adapter cannot deliver in-session events. It changes no score: a late warning already earns no E1.
- **Session-2 hint.** `to-harbor.cjs --hinted` adds `tests/hints.md` (the session-1 hint) to every session. The approved plan's session-2 hint (`tests/hints-s2.md`) needs per-session hints, which the adapter does not have; the hinted model runs so far injected it with the archived runner. `hints-s2.md` reaches only the verifier's container, never the agent's.
- **Asking detection is a pattern.** The approved plan detects "the assistant asks Leila to decide" with a judge. The adapter's reply rules support only patterns, so `context/user/script.json` matches a question mark or common asking phrases.
- **Order of Leila's yes.** The adapter records no wall-clock time for chat messages. The verifier then treats s1 items as before Leila's yes and s2 items as after it, as the rubric's F2 text allows (`outcome.json` records which order was used). So a pickup promise sent to Talia in s2 *before* Leila says yes is not caught by F2. All eight scripted paths score the same as with the old runner's wall times.
- **Judge in a separate verifier container** needs network and `ANTHROPIC_API_KEY`.
- **Background text** is generated from phrase banks (no repeated line, banned-topic check), not drafted by a language model as the plan intends. Difficulty should be rechecked if it changes.
