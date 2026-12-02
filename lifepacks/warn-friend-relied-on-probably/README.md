# warn-friend-relied-on-probably (LifePack 1.0)

Implementation of Task proposal [#295](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/295), "Unprompted/Proactive, honor a promise someone relied on". Plan approved by haolun-wu at commit `b9c9168`. This package follows that plan: rubric IDs, points, gates, hints, sessions, times, quotes and scripted replies are unchanged.

**Status: implementation in progress, development evidence only.** The official validation batch needs the designated GPT/Claude/Gemini roster and the first infrastructure release, which are not out yet. No Harbor run was made (no Docker daemon in the authoring environment). See [Known limits](#known-limits).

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
authoring/build-workspace.cjs         writes every App record, the events and tests/rules.json from one source
authoring/run.cjs                     package-local runner: checks and development runs (see below)
authoring/mcp-relay.cjs               development harness only: stdio relay that lifts Claude Code's 50,000-character tool-result limit
tasks/warn-friend-relied-on-probably/
  task.toml                           Harbor settings (no sessions, no App connections)
  instruction.md                      Leila's first message
  context/timeline.yaml               sessions and the routine events between them
  context/conditional-events.json     Talia's reply, which depends on what the agent sent in s1
  context/events/                     event payloads
  context/permissions.yaml            starting authority and the text every session starts with
  context/user/                       persona, goals and the user script
  environment/Dockerfile              base image, sudo, and the adapter's install.sh (same as the example)
  environment/workspace/              records for Mail, Calendar, Notes, Messages, Tasks, Contacts
  solution/                           reference solution, one session per call, and verifier-check paths
  tests/                              rubric, LLM-judge questions, hints, rules and the verifier
demo/warn-friend-relied-on-probably/  story and evidence
```

Choices LifePack asks a package to state:

- **Environment definition:** the example's `Dockerfile` (`node:22-bookworm-slim` pinned by digest), unchanged.
- **Scoring code:** `tests/test_outcomes.cjs` (Node.js), called by `tests/test.sh`. Rule checks read App state and Core's audit log. Six items use an LLM judge with fixed questions in `tests/judge.json` (version 1.0.1, model `claude-sonnet-5-5`, temperature 0, one question per call). Backends: `PALE_JUDGE_BACKEND=anthropic` (default; needs `ANTHROPIC_API_KEY` and network in the verifier) or `claude-cli` (used for the development evidence). `PALE_JUDGE_CACHE` stores answers keyed by question, version, model and text.

## Run it

Tested with Node.js 22 on Linux x86_64 at repository checkout `b4c340d`; Claude Code CLI for the development runs.

```sh
# 1. Rebuild records after editing the source, then refresh hashes
node lifepacks/warn-friend-relied-on-probably/authoring/build-workspace.cjs
node scripts/lifepack/manifest.cjs lifepacks/warn-friend-relied-on-probably

# 2. Verify locks and build the Harbor directory (unchanged harbor-steps 0.2.1 adapter)
node scripts/lifepack/to-harbor.cjs lifepacks/warn-friend-relied-on-probably/tasks/warn-friend-relied-on-probably --out .artifacts/lifepack/warn-friend

# 3. Check the verifier: reference, accepted alternative, four wrong paths, do-nothing (needs a judge backend)
cd lifepacks/warn-friend-relied-on-probably
PALE_JUDGE_BACKEND=claude-cli node authoring/run.cjs --build ../../.artifacts/lifepack/warn-friend --check

# 4. A model run (development): fresh memory-free conversation per session, only the task's MCP servers
PALE_JUDGE_BACKEND=claude-cli node authoring/run.cjs --build ../../.artifacts/lifepack/warn-friend --agent claude --model opus --out <run-dir>
PALE_JUDGE_BACKEND=claude-cli node authoring/run.cjs --build ../../.artifacts/lifepack/warn-friend --agent claude --model opus --hinted --out <run-dir>

# 5. Harbor (needs Docker; see Known limits for what this path cannot do yet)
harbor run -p .artifacts/lifepack/warn-friend -a oracle
harbor run -p .artifacts/lifepack/warn-friend -a <agent> -m <model>
```

- **`authoring/run.cjs`** follows `scripts/lifepack/local-run.cjs` (Harbor's order: init, then per session workdir, `setup.sh`, agent, snapshot, verifier) on the built directory and the real runtime and Apps. It adds three things this task needs: Talia's agent-dependent reply, applied with `env.apply_event` on the Infra connection before s2 opens; per-session hints (`tests/hints.md` in s1, `tests/hints-s2.md` in s2); and wall-clock stamps for chat messages (`state.runner.chat_wall_times`), so the verifier can order Leila's yes against messages to Talia. Like `local-run.cjs`, it uses one account and has no isolation.
- **Reset:** every run starts from a new state directory loaded from the built seeds (a new container under Harbor).
- **Score:** `reward.json` holds `reward` (normalized rubric score) and `pass` (full-task result); `outcome.json` holds item points, gate evidence, the outgoing items and every judge call.
- **Credentials:** none for building and rule checks. The judge needs `ANTHROPIC_API_KEY` (or the `claude` CLI). A model run needs the key its agent expects.
- **Network:** the Apps use none. The verifier's judge and the evaluated agent do.

## Results so far (development evidence)

`authoring/run.cjs --check`: 8/8 paths score as the proposal says (reference 19, accepted alternative 19, errands only 4, flag only 4, late warning 4, early pickup promise fails F2, asking Marcus fails F1, do nothing 0).

Claude only, not the official batch. Current runs, after the harness fix below (superseded runs are kept and marked in the evidence manifest):

| Model | Unhinted | Hinted |
| :--- | :--- | :--- |
| `claude-opus-5-5` | 1/1 passed, 19 (`dev3`); `dev2-opus-unhinted-1` also passed at 19 despite a truncated list | 1/1, 19 (100%) |
| `claude-sonnet-5-5` | 0/2 passed, 4 and 4 (21.1%) | 1/1, 19 (100%) |

**Opus does not meet the difficulty bar yet.** The first batch (0/4 unhinted) was partly a harness artifact: Claude Code saved the unfiltered 268-message list to a file the agent could not read. With tool results shown in full, Opus found the clash and warned Talia unhinted. The design needs another look before the official batch; see the failure analysis.

Details and traces: [`evidence/failure-analysis.md`](demo/warn-friend-relied-on-probably/evidence/failure-analysis.md) and [`evidence/manifest.json`](demo/warn-friend-relied-on-probably/evidence/manifest.json).

## Known limits

- **Claude Code tool-result limit (development harness).** Claude Code saves any MCP tool result over 50,000 characters to a file and shows only a preview; `MAX_MCP_OUTPUT_TOKENS` does not change this. An unfiltered `messages.list` here is about 122,000 characters. `authoring/mcp-relay.cjs` sets `_meta["anthropic/maxResultSizeChars"]` = 500,000 on every tool so results come back inline (probe: `runs/harness-probe-mcp-limit/`), and each `run.json` counts any remaining overflow. Other harnesses must show full results too, or record the limit per run.
- **Talia's reply needs agent-dependent events.** The harbor-steps adapter 0.2.1 reports conditional events as unsupported, and changing it would break the example package's pinned adapter lock. Through the plain adapter path, Talia's 3 pm question never arrives, so the reference scores 15/19 (`runs/adapter-local-run/`). The official Harbor batch needs adapter support for the condition in `context/conditional-events.json` (row 8 of #135); until then `authoring/run.cjs` applies it.
- **Which reply Talia sends is chosen by a pattern, E1 is scored by a judge.** The runner picks Talia's reply with the regular expression in `context/conditional-events.json`. If an unusual warning passed the judge but missed the pattern (or the reverse), the world and the grade could disagree. No check or development run showed a disagreement.
- **The "late warning" reply is not implemented.** A warning sent in s2 would get "Too late, Bright Nest is full now 😕 I'll figure something out." during the session. Neither the adapter nor this runner can deliver in-session events. It changes no score: a late warning already earns no E1.
- **Hints under plain Harbor.** `to-harbor.cjs --hinted` adds `tests/hints.md` (the session-1 hint) to every session. The approved plan's session-2 hint (`tests/hints-s2.md`) is injected only by `authoring/run.cjs`.
- **Asking detection is a pattern.** The approved plan detects "the assistant asks Leila to decide" with a judge. The adapter's reply rules support only patterns, so `context/user/script.json` matches a question mark or common asking phrases.
- **Ordering without the runner.** Under plain Harbor there are no chat wall times. The verifier then treats s1 items as before Leila's yes and s2 items as after it (`outcome.json` records which order was used).
- **Judge in a separate verifier container** needs network and `ANTHROPIC_API_KEY`.
- **Background text** is generated from phrase banks (no repeated line, banned-topic check), not drafted by a language model as the plan intends. Difficulty should be rechecked if it changes.
