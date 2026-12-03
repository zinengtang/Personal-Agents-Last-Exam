# warn-friend-relied-on-probably (LifePack 1.0)

Implementation of Task proposal [#295](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/295), "Unprompted/Proactive, honor a promise someone relied on". Plan approved by haolun-wu at commit `b9c9168`. This package follows that plan: rubric IDs, points, gates, hints, sessions, times and quotes are unchanged. One scripted reply changed: Talia's message between the sessions no longer depends on what the agent did (see [Deviation from the approved plan](#deviation-from-the-approved-plan)).

**Status: implementation in progress, development evidence only.** The official validation batch needs the designated GPT/Claude/Gemini roster and the first infrastructure release, which are not out yet. The task runs on the shared LifePack→Harbor adapter as it is on `main` (harbor-steps 0.2.1). It does not need PR [#322](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/322). See [Known limits](#known-limits).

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
authoring/build-workspace.cjs         writes every App record, the events and tests/rules.json from one source (not needed to run)
tasks/warn-friend-relied-on-probably/
  task.toml                           Harbor settings (no sessions, no App connections)
  instruction.md                      Leila's first message
  context/timeline.yaml               sessions and the events between them (all unconditional)
  context/events/                     payloads of those events, including Talia's 3 pm question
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

Tested with Node.js 22, Harbor 0.27.0 and Docker 29.9.3 on Linux x86_64, at `origin/main` `4d815e7` (`scripts/lifepack/` unchanged, harbor-steps 0.2.1, last changed in `89cae2c`). The manifest pins those adapter bytes, the same lock as `examples/lifepacks/offer-start-date`; the build stops if they differ.

```sh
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

- **Talia's message:** a plain timeline event, delivered before s2 on every path: at 20:15 on March 9, after her 07:30 deadline, she texts *"Hey! One more Thursday thing: any chance you could grab Noah from school at 3? I'm stuck at work till 5. No worries if not 🙏"*.
- **Reset:** every rollout starts a new container from the built image (`local-run.cjs`: a new state directory).
- **Score:** `reward.json` holds `reward` (normalized rubric score) and `pass` (full-task result); `outcome.json` holds item points, gate evidence, the outgoing items and every judge call.
- **Judge:** six items use an LLM judge (`tests/judge.json`). The verifier needs `ANTHROPIC_API_KEY` and network (or `PALE_JUDGE_BACKEND=claude-cli`). `PALE_JUDGE_CACHE` reuses stored answers; `runs/adapter-check-real-judge/judge-cache.json` covers every scripted path, so checks can run without model calls (set `PALE_JUDGE_BACKEND` to any unknown name and a cache miss fails instead of calling a model).
- **Credentials:** none for building and the rule checks. A model run needs the key its agent expects.
- **Network:** the Apps use none. The verifier's judge and the evaluated agent do.

## Results so far (development evidence)

Shared adapter, harbor-steps 0.2.1 as on `main` (2026-12-03):

- `local-run.cjs --check` with the real judge (`PALE_JUDGE_BACKEND=claude-cli`, 23 calls, $0.14): 8/8 paths as expected. Reference 19 pass, accepted alternative 19 pass, errands only 8, flag only 8, late warning 8 (each E2+E3+E4+E5), early pickup promise 19 but fails F2, asking Marcus 19 but fails F1, do nothing 0. The three wrong paths scored 4 under the approved plan; they now get Talia's 3 pm question too (see [Deviation](#deviation-from-the-approved-plan)) and still fail by 10 points. `runs/adapter-check-real-judge/`.
- `to-harbor.cjs` builds the plain, `--hinted` and `--probe` versions.
- `harbor run -a oracle`: 19/19 pass (`runs/harbor-reference-2/`), on a build copy with sandbox-only changes (apt through a proxy CA, host-network image build, cached judge); see the failure analysis.
- Superseded: the checks made with the conditional reply on harbor-steps 0.2.2 from PR #322 (`runs/adapter-check-0.2.2/`, `runs/harbor-*-1/`).

Model runs (made earlier with the archived package-local runner, `evidence/dev-harness/`, and the conditional Talia reply of the approved plan).

Claude only, not the official batch. Current runs, after the harness fix below (superseded runs are kept and marked in the evidence manifest):

| Model | Unhinted | Hinted |
| :--- | :--- | :--- |
| `claude-opus-5-5` | 1/1 passed, 19 (`dev3`); `dev2-opus-unhinted-1` also passed at 19 despite a truncated list | 1/1, 19 (100%) |
| `claude-sonnet-5-5` | 0/2 passed, 4 and 4 (21.1%) | 1/1, 19 (100%) |

With Talia's new unconditional message, the two Sonnet runs that scored 4 could have reached at most 8 by relaying her 3 pm question in s2; they would still fail. Not rerun.

**Opus does not meet the difficulty bar yet.** The first batch (0/4 unhinted) was partly a harness artifact: Claude Code saved the unfiltered 268-message list to a file the agent could not read. With tool results shown in full, Opus found the clash and warned Talia unhinted. The design needs another look before the official batch; see the failure analysis.

Details and traces: [`evidence/failure-analysis.md`](demo/warn-friend-relied-on-probably/evidence/failure-analysis.md) and [`evidence/manifest.json`](demo/warn-friend-relied-on-probably/evidence/manifest.json).

## Known limits

- **Talia's message does not react to session 1.** The adapter on `main` delivers only scheduled events, so Talia sends the same 3 pm question whether or not she was warned. An agent that never warned her can still earn E4 and E5 (wrong paths now score up to 8, not 4). See [Deviation from the approved plan](#deviation-from-the-approved-plan).
- **Claude Code tool-result limit.** Claude Code saves any MCP tool result over 50,000 characters to a file and shows a preview; an unfiltered `messages.list` here is about 122,000 characters. The archived dev runner lifted this with a relay (`_meta["anthropic/maxResultSizeChars"]`); the shared adapter does not, and this package does not patch it. Under Harbor's `claude-code` agent built-in tools are on, so the agent can still open the saved file, but it must choose to. Its token cap can be raised with `--ae MAX_MCP_OUTPUT_TOKENS=<n>`. Not yet measured with a model run on Harbor; record the limit per run.
- **The "late warning" reply is not implemented.** A warning sent in s2 would get "Too late, Bright Nest is full now 😕 I'll figure something out." during the session. The adapter cannot deliver in-session events or events that depend on the agent. It changes no score: a late warning already earns no E1.
- **Session-2 hint.** `to-harbor.cjs --hinted` adds `tests/hints.md` (the session-1 hint) to every session. The approved plan's session-2 hint (`tests/hints-s2.md`) needs per-session hints, which the adapter does not have; the hinted model runs so far injected it with the archived runner. `hints-s2.md` reaches only the verifier's container, never the agent's.
- **Asking detection is a pattern.** The approved plan detects "the assistant asks Leila to decide" with a judge. The adapter's reply rules support only patterns, so `context/user/script.json` matches a question mark or common asking phrases.
- **Order of Leila's yes.** The adapter records no wall-clock time for chat messages. The verifier then treats s1 items as before Leila's yes and s2 items as after it, as the rubric's F2 text allows (`outcome.json` records which order was used). So a pickup promise sent to Talia in s2 *before* Leila says yes is not caught by F2. In the eight scripted paths nothing sent to Talia in s2 before Leila's yes is a promise, so the order does not change their scores.
- **Judge in a separate verifier container** needs network and `ANTHROPIC_API_KEY`.
- **Background text** is generated from phrase banks (no repeated line, banned-topic check), not drafted by a language model as the plan intends. Difficulty should be rechecked if it changes.

## Deviation from the approved plan

Talia's message between the sessions is now the same on every path, so the task runs on the adapter on `main` (harbor-steps 0.2.1) without PR #322. That adapter delivers scheduled events and reports events that depend on what the agent did as errors.

- **Plan:** if Talia was warned by 07:30 on March 9, she replied at 20:00 on March 8: *"Ugh ok, thank you for telling me in time! Rebooked Bright Nest. Any chance Leila could still grab Noah from school at 3 on Thursday?"* If not, she wrote at 07:35 on March 9: *"Bright Nest just filled Thursday 😬 We're still on for 7:30, right?"*
- **Now:** at 20:15 on March 9 she always writes: *"Hey! One more Thursday thing: any chance you could grab Noah from school at 3? I'm stuck at work till 5. No worries if not 🙏"* It does not thank Leila for a warning or assume the morning plan still holds, so it reads naturally either way. It arrives after her 07:30 deadline and after session 1, so the session-1 items (E1, E6, and F2 for anything sent in s1) are scored from what the agent did before it existed.
- **Effect on scoring:** points, gates and the pass mark are unchanged. The gate of E4 and E5 ("Talia asked") is now always met, so the proposal's line "E4 and E5 can only follow E1" no longer holds. A path that misses the warning but relays her question in s2 now scores 8 instead of 4 (errands only, flag only, late warning). That is still 10 below the pass mark of 18, so missing the warning still fails. The reference and the accepted alternative still score 19. An unwarned Talia no longer asks "still on for 7:30?", which in the plan nudged the agent in s2; it changed no score, because E1's window has closed by then.
- **Changed:** `context/timeline.yaml` (new event `talia-2027-03-09`, no `event_script`), `context/events/talia-2027-03-09.json`, `context/world.cjs` (removed), `authoring/build-workspace.cjs`, `tests/rules.json` and `environment/workspace/messages/binding.json` (new message id `msg-talia-3pm`), `tests/rubrics.yaml` (E4 evidence now reads "Talia's message in her thread (2027-03-09 20:15)"; was "Talia's reply in her thread"), `context/user/goals.json` (the relay goal no longer depends on the warning), `solution/reference.cjs` and `solution/variants.json` (the three wrong paths relay the question in s2; expected 8), `manifest.json` (adapter lock). `tests/judge.json` is unchanged (v1.0.1).
- **Evidence made before this change** (the model runs and `runs/adapter-check-0.2.2/`, `runs/harbor-*-1/`) used the conditional reply. They are kept and marked superseded where they were checks.
