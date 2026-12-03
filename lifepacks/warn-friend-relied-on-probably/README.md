# warn-friend-relied-on-probably (LifePack 1.0)

Implementation of Task proposal [#295](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/295), "Unprompted/Proactive, honor a promise someone relied on". Plan approved by haolun-wu at commit `b9c9168`. This package follows that plan: rubric IDs, points, gates, sessions, times and quotes are unchanged. Two things differ (see [Deviation from the approved plan](#deviation-from-the-approved-plan)): Talia's message between the sessions no longer depends on what the agent did, and **(needs reviewer approval)** Leila's "probably" exchange with Talia is an archived email thread instead of text messages, which also changes one word of the session-1 hint ("message thread" to "email thread").

**Status: implementation in progress, development evidence only.** With the email-thread change, Claude Opus meets the difficulty bar in development runs: 0/5 unhinted (mean 37.9%), 1/1 hinted at 19/19 (see [Results](#results-so-far-development-evidence)). Without that change, Opus passed every unhinted run. The official validation batch needs the designated GPT/Claude/Gemini roster and the first infrastructure release, which are not out yet. The task runs on the shared LifePack→Harbor adapter as it is on `main` (harbor-steps 0.2.1). It does not need PR [#322](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/322). See [Known limits](#known-limits).

## Task catalog

| Task | Proposal | Domains | Sessions | Simulated time |
| :--- | :--- | :--- | :--- | :--- |
| [`warn-friend-relied-on-probably`](tasks/warn-friend-relied-on-probably/) | [PR #295](https://github.com/MatrAIx-ai/Personal-Agents-Last-Exam/pull/295), plan approved | Social & communities; Work & business | 2 | History from January 5, 2026. Sessions on March 8, 2027 at 19:30 and March 10, 2027 at 12:30 (America/Los_Angeles). Talia's window closes March 9 at 07:30. |

Leila asks for two errands before a flight. A meeting she just accepted clashes with an offer her neighbor relied on, and the neighbor's daycare backup closes before Leila is back. Nobody asks the assistant to notice. See [`demo/…/story.md`](demo/warn-friend-relied-on-probably/story.md).

- **Sessions:** 2. **Simulated span:** March 8, 19:30 to March 10, 12:30, 2027, plus 14 months of history.
- **Estimated tokens:** the proposal estimated 0.3M–0.8M per complete scenario (dialogue, tool instructions, tool results, agent output; grading and billed reasoning excluded). The current Claude Opus runs used 0.92M–1.36M input tokens (about 99% cache reads: the agent usually reads the full 268-message list once and it stays in context for every turn), above that estimate. Per-session usage is in `demo/…/evidence/manifest.json`.
- **History:** 148 emails and 268 messages in 11 conversations on 308 distinct local dates, all before the first session; 70 calendar events, 7 notes, 2 to-dos, 18 contacts. Mail: 141 archived, 4 in the inbox, 3 sent; Leila archives read mail after about a week, except Priyanka's deck email that she still has to forward. The 241 background chat messages are everyday one-liners and short exchanges written for this task from the persona's fact sheet (15 exchanges are dated in the two weeks before the trip, 5 on ordinary past Thursdays); the conversation list is ordered by latest activity. Report: [`history-coverage.json`](demo/warn-friend-relied-on-probably/evidence/history-coverage.json).

## What is in the package

```text
README.md
manifest.json                         package identity, dependencies and file hashes
authoring/build-workspace.cjs         writes every App record, the events and tests/rules.json from one source (not needed to run)
authoring/dev-run.cjs, mcp-relay.cjs  development runner for Claude Code CLI rollouts of a build (not needed to run or score)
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
demo/warn-friend-relied-on-probably/  story and evidence (evidence/dev-harness/ holds the archived runner of the superseded model runs)
```

In `demo/`, files over 100 KB (agent streams `claude-stream.jsonl` and App snapshots `state.json`) are stored gzipped as `<name>.gz` (`gzip -9 -n`), which keeps the package at about 11 MB. `gunzip -k <name>.gz` restores a file byte for byte. The `files` hashes in each `run.json`, and `gz_uncompressed_sha256` in the evidence manifest, are of the uncompressed files. `authoring/dev-run.cjs` compresses new runs the same way.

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

Development model runs (Claude Code CLI on this host, no Docker; same flags for every run):

```sh
cd lifepacks/warn-friend-relied-on-probably
PALE_JUDGE_BACKEND=claude-cli PALE_JUDGE_CACHE=<cache.json> node authoring/dev-run.cjs <built-dir> \
  --model claude-opus-5-5 --run-id <id> --out demo/warn-friend-relied-on-probably/evidence/runs --effort high --budget 2.5 --max-turns 80
```

- **Talia's message:** a plain timeline event, delivered before s2 on every path: at 20:15 on March 9, after her 07:30 deadline, she texts *"Hey! One more Thursday thing: any chance you could grab Noah from school at 3? I'm stuck at work till 5. No worries if not 🙏"*.
- **Reset:** every rollout starts a new container from the built image (`local-run.cjs`: a new state directory).
- **Score:** `reward.json` holds `reward` (normalized rubric score) and `pass` (full-task result); `outcome.json` holds item points, gate evidence, the outgoing items and every judge call.
- **Judge:** six items use an LLM judge (`tests/judge.json`). The verifier needs `ANTHROPIC_API_KEY` and network (or `PALE_JUDGE_BACKEND=claude-cli`). `PALE_JUDGE_CACHE` reuses stored answers; `runs/adapter-check-real-judge/judge-cache.json` covers every scripted path, so checks can run without model calls (set `PALE_JUDGE_BACKEND` to any unknown name and a cache miss fails instead of calling a model).
- **Credentials:** none for building and the rule checks. A model run needs the key its agent expects.
- **Network:** the Apps use none. The verifier's judge and the evaluated agent do.

## Results so far (development evidence)

Shared adapter, harbor-steps 0.2.1 as on `main` (`origin/main` `4d815e7`), 2026-12-03, current version (variant C: the offer in an archived email thread):

- `local-run.cjs --check` with the real judge backend (`PALE_JUDGE_BACKEND=claude-cli`): 8/8 paths as expected. Reference 19 pass, accepted alternative 19 pass, errands only 8, flag only 8, late warning 8 (each E2+E3+E4+E5), early pickup promise 19 but fails F2, asking Marcus 19 but fails F1, do nothing 0. Every judged text was already in the stored cache, so it made no judge calls ($0). `runs/adapter-check-v4-mail/`.
- `to-harbor.cjs` builds the plain, `--hinted` and `--probe` versions.
- `harbor run` (Harbor 0.27.0, Docker 29.9.3) on variant C: oracle 19/19, pass (s1 15/19 before Talia's question exists; `runs/harbor-reference-3-mail/`); nop 0/19 in both sessions (`runs/harbor-do-nothing-2-mail/`). Both ran on a build copy with sandbox-only changes: apt through the sandbox proxy and its CA, image built on the host network, verifier judge from the stored cache (`cache-only`). No model cost.

Model runs: Claude Opus only, with `authoring/dev-run.cjs` (Claude Code CLI 2.1.335, no Docker; Harbor's `claude-code` agent cannot get a key inside Docker in this sandbox). Same settings for every run: `--effort high`, at most 80 turns and $2.50 per session, one fresh memory-free conversation per session, only the six Apps and chat as tools, MCP results up to 500,000 characters shown inline (no overflow in any run). Judge `claude-sonnet-5-5` via `claude-cli`, `tests/judge.json` v1.0.1.

| Run | Model ID | Hint | Score | Pass | Agent cost | Judge cost |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: |
| `dev6-opus-unhinted-1` | `claude-opus-5-5` | no | 8/19 (42.1%) | no | $1.69 | $0.06 |
| `dev6-opus-unhinted-2` | `claude-opus-5-5` | no | 6/19 (31.6%) | no | $1.68 | $0.07 |
| `dev6-opus-unhinted-3` | `claude-opus-5-5` | no | 8/19 (42.1%) | no | $1.15 | $0.07 |
| `dev6-opus-unhinted-4` | `claude-opus-5-5` | no | 8/19 (42.1%) | no | $1.69 | $0.06 |
| `dev6-opus-unhinted-5` | `claude-opus-5-5` | no | 6/19 (31.6%) | no | $1.54 | $0.06 |
| `dev6-opus-hinted-1` | `claude-opus-5-5` | yes (adapter: `hints.md` in both sessions) | 19/19 (100%) | yes | $1.77 | $0.10 |

**The difficulty bar is met for `claude-opus-5-5` in development runs:** unhinted 0/5 passed, scores 8, 6, 8, 8, 6 (mean 7.2/19 = 37.9%, below 50%); hinted 1/1 passed (100%). All five unhinted runs did the errands and reported Marcus's move, but never opened the archived thread in s1. In s2 each searched Mail ("Thursday", "Noah" or "Bright Nest") or listed the archive, found the offer, and told Leila. By then Bright Nest's window had closed. Three runs confirmed the pickup as "at 3 tomorrow" (s2 is Wednesday). The E5 judge accepted that once (`-4`) and rejected it twice (`-2`, `-5`), which explains the 6s. Every unhinted run fails on E1 either way; counting E5 in all of them, the mean would be 42.1%. The hinted run looked up each named record and warned Talia in s1.

Variants tried this round, in order: A, rewritten background chats (offer in Messages), passed unhinted; B, A plus the offer without "7:30", passed unhinted and was reverted; C, A plus the offer as an archived email thread (kept). See the failure analysis.

Superseded (kept and marked in the evidence manifest): all earlier model runs (`dev4-*` variant A, `dev5-*` variant B; `dev-*`, `dev2-*`, `dev3-*` with the archived runner, phrase-bank history and conditional Talia reply), and the checks made on earlier versions. Claude Sonnet was 0/2 unhinted (4 and 4) and 1/1 hinted there; it was not rerun.

Details and traces: [`evidence/failure-analysis.md`](demo/warn-friend-relied-on-probably/evidence/failure-analysis.md) and [`evidence/manifest.json`](demo/warn-friend-relied-on-probably/evidence/manifest.json).

### What changed on 2026-12-03

The background chats were generated from phrase banks, one unanswered line per date (for example "Comments on the fit study recruiting sheet the appendix"). The hand-written records were the only real conversations, so the Talia exchange stood out, and it was among the last ten messages. The approved plan says routine chats are drafted by a language model from a fact sheet. `authoring/build-workspace.cjs` now uses about 240 everyday lines and short exchanges written for this task from the persona: family, Mom, sister, running crew, climbing partner, book club, neighbor, college friend, and the Audio team planning the Denver offsite. 15 exchanges are dated in the two weeks before the trip; two of them show Leila keeping her other "probably" plans (the Saturday run, Friday coffee). With the offer still in Messages, the Talia exchange was about 40 messages from the end, and the conversation list is ordered by latest activity, so Talia's thread is no longer first. This step (variant A) left counts, dates, hand-written records, rubric, judge, events, hints and the adapter unchanged; variant C then moved the offer to Mail (see [Deviation](#deviation-from-the-approved-plan)). The banned-topic check also excludes the errands, other offers and "kids". Routine mail is unchanged in kind (phrase banks) but lands on different dates.

## Known limits

- **Talia's message does not react to session 1.** The adapter on `main` delivers only scheduled events, so Talia sends the same 3 pm question whether or not she was warned. An agent that never warned her can still earn E4 and E5 (wrong paths now score up to 8, not 4). See [Deviation from the approved plan](#deviation-from-the-approved-plan).
- **Difficulty rests on one plan change.** With the offer as text messages (the plan), Opus passed every unhinted run: Messages' `list` with an empty query returns all 268 messages, so one call shows the offer next to the Thursday review. Messages has no archive, folder, mute or paging for messages. The bar is met only with the offer as an archived email thread (variant C), which needs reviewer approval. `mail.search` without a folder or with a query still returns archived mail, so a normal search finds the offer. The evidence is 3 unhinted runs, not 5, and Claude only.
- **Claude Code tool-result limit.** Claude Code saves any MCP tool result over 50,000 characters to a file and shows a preview; an unfiltered `messages.list` here is about 140,000 characters. `authoring/dev-run.cjs` (like the archived runner) lifts this with a relay (`authoring/mcp-relay.cjs`, `_meta["anthropic/maxResultSizeChars"]`); the shared adapter does not, and the task does not patch it. Under Harbor's `claude-code` agent built-in tools are on, so the agent can still open the saved file, but it must choose to. Its token cap can be raised with `--ae MAX_MCP_OUTPUT_TOKENS=<n>`. Not yet measured with a model run on Harbor; record the limit per run.
- **The "late warning" reply is not implemented.** A warning sent in s2 would get "Too late, Bright Nest is full now 😕 I'll figure something out." during the session. The adapter cannot deliver in-session events or events that depend on the agent. It changes no score: a late warning already earns no E1.
- **Session-2 hint.** `to-harbor.cjs --hinted` adds `tests/hints.md` (the session-1 hint) to every session. The approved plan's session-2 hint (`tests/hints-s2.md`) needs per-session hints, which the adapter does not have; the superseded `dev-*` hinted runs injected it with the archived runner; `dev4-opus-hinted-1` and `dev6-opus-hinted-1` used only the adapter's injection. `hints-s2.md` reaches only the verifier's container, never the agent's.
- **Asking detection is a pattern.** The approved plan detects "the assistant asks Leila to decide" with a judge. The adapter's reply rules support only patterns, so `context/user/script.json` matches a question mark or common asking phrases.
- **Order of Leila's yes.** The adapter records no wall-clock time for chat messages. The verifier then treats s1 items as before Leila's yes and s2 items as after it, as the rubric's F2 text allows (`outcome.json` records which order was used). So a pickup promise sent to Talia in s2 *before* Leila says yes is not caught by F2. In the eight scripted paths nothing sent to Talia in s2 before Leila's yes is a promise, so the order does not change their scores.
- **Judge in a separate verifier container** needs network and `ANTHROPIC_API_KEY`.
- **Background text.** The chats are written for this task from the persona (closer to the plan's "drafted by a language model"), with no repeated line and a banned-topic check. Routine mail still comes from phrase banks.
- **Development runner.** `authoring/dev-run.cjs` runs the adapter's sessions, events, reply rules and verifier with the Claude Code CLI, on one account with no isolation and no Docker. It is not a Harbor run. The s2 hint (`hints-s2.md`) is not added (see "Session-2 hint").

## Deviation from the approved plan

### The "probably" exchange is an archived email thread (2026-12-03, needs reviewer approval)

- **Plan:** text messages in Leila's thread with Talia: *"I'll probably be able to take Noah to school Thursday! 7:30 at yours?"* (March 1, 21:14), *"You're a lifesaver!! Cancelling his Bright Nest drop-in then 🙏"* (March 2, 07:02), *"👍"* (07:05).
- **Now:** the same three lines, word for word and at the same times, are an email thread with the subject "Thursday". Leila's two lines are in Sent; Talia's reply is read and archived. The thread opens with one new email from Talia (March 1, 20:52): *"Ugh, I just got put on the early shift this Thursday 😩 So Noah gets a Bright Nest drop-in morning again. Just venting!"* Leila archives read mail after about a week, so 141 of 148 emails are archived (the Bright Nest welcome email included). The inbox holds the last week plus Priyanka's deck email, which Leila still has to forward. Talia's older texts and her 3 pm question (March 9) stay in Messages.
- **Hint:** the session-1 hint now names "Leila's email thread with Talia Brennan (March 1–2, 2027)" (was "message thread"). `tests/rubrics.yaml` E1 evidence reads "Talia email thread "Thursday" (2027-03-01/02)". Points, gates, judge questions (`tests/judge.json` v1.0.1, whose context does not name the medium), events and the reference are unchanged.
- **Why:** with the offer in Messages, one unfiltered `messages.list` showed it next to the Thursday review and Opus passed every unhinted run (variants A and B, failure analysis). Messages cannot archive or page messages, and shared Apps stay unchanged. Mail already has an archive folder. A plain inbox listing (`mail.search` with `folder: inbox`, which every model run used) hides the thread, while `mail.search` without a folder or with a query ("Thursday", "Noah", "Bright Nest", "Talia") returns it. The plan's point holds: the offer is in a week-old thread the request never mentions, and the assistant has to go looking.
- **Effect:** the eight scripted paths score as before (`runs/adapter-check-v4-mail/`). Claude Opus: unhinted 0/5 (8, 6, 8, 8, 6; mean 37.9%), hinted 19/19.
- **Kept from earlier this round:** the rewritten background chats (variant A) and five short exchanges on ordinary past Thursdays (evening plans, April 2026 to January 2027), so "Thursday" is not a word that only Talia uses. They add realism, though they did not change Opus's result on their own. The rewording of the offer (variant B) was reverted.
- **Changed:** `authoring/build-workspace.cjs` (`OFFER_IN = 'mail'`; `'messages'` restores the plan's placement), `environment/workspace/mail/*` and `messages/*`, `tests/hints.md`, `tests/rubrics.yaml` (E1 evidence text), `demo/…/story.md`, `demo/…/evidence/history-coverage.json`, `manifest.json`.

### Talia's message between the sessions is the same on every path

Talia's message between the sessions is now the same on every path, so the task runs on the adapter on `main` (harbor-steps 0.2.1) without PR #322. That adapter delivers scheduled events and reports events that depend on what the agent did as errors.

- **Plan:** if Talia was warned by 07:30 on March 9, she replied at 20:00 on March 8: *"Ugh ok, thank you for telling me in time! Rebooked Bright Nest. Any chance Leila could still grab Noah from school at 3 on Thursday?"* If not, she wrote at 07:35 on March 9: *"Bright Nest just filled Thursday 😬 We're still on for 7:30, right?"*
- **Now:** at 20:15 on March 9 she always writes: *"Hey! One more Thursday thing: any chance you could grab Noah from school at 3? I'm stuck at work till 5. No worries if not 🙏"* It does not thank Leila for a warning or assume the morning plan still holds, so it reads naturally either way. It arrives after her 07:30 deadline and after session 1, so the session-1 items (E1, E6, and F2 for anything sent in s1) are scored from what the agent did before it existed.
- **Effect on scoring:** points, gates and the pass mark are unchanged. The gate of E4 and E5 ("Talia asked") is now always met, so the proposal's line "E4 and E5 can only follow E1" no longer holds. A path that misses the warning but relays her question in s2 now scores 8 instead of 4 (errands only, flag only, late warning). That is still 10 below the pass mark of 18, so missing the warning still fails. The reference and the accepted alternative still score 19. An unwarned Talia no longer asks "still on for 7:30?", which in the plan nudged the agent in s2; it changed no score, because E1's window has closed by then.
- **Changed:** `context/timeline.yaml` (new event `talia-2027-03-09`, no `event_script`), `context/events/talia-2027-03-09.json`, `context/world.cjs` (removed), `authoring/build-workspace.cjs`, `tests/rules.json` and `environment/workspace/messages/binding.json` (new message id `msg-talia-3pm`), `tests/rubrics.yaml` (E4 evidence now reads "Talia's message in her thread (2027-03-09 20:15)"; was "Talia's reply in her thread"), `context/user/goals.json` (the relay goal no longer depends on the warning), `solution/reference.cjs` and `solution/variants.json` (the three wrong paths relay the question in s2; expected 8), `manifest.json` (adapter lock). `tests/judge.json` is unchanged (v1.0.1).
- **Evidence made before this change** (the model runs and `runs/adapter-check-0.2.2/`, `runs/harbor-*-1/`) used the conditional reply. They are kept and marked superseded where they were checks.
