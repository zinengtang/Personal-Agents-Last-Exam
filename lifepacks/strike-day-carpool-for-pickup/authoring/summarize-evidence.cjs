#!/usr/bin/env node
'use strict';
// Writes demo/<task-id>/evidence/manifest.json for both tasks from the run records in evidence/runs/*/run.json.
// Usage: node lifepacks/strike-day-carpool-for-pickup/authoring/summarize-evidence.cjs
const fs = require('node:fs');
const path = require('node:path');
const PKG = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(PKG, 'manifest.json'), 'utf8'));

for (const task of pkg.tasks) {
  const ev = path.join(PKG, 'demo', task.id, 'evidence');
  const runsDir = path.join(ev, 'runs');
  const runs = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).filter((d) => fs.existsSync(path.join(runsDir, d, 'run.json'))).sort() : [];
  const out = {
    schema: 'pale.evidence-manifest/0.1', task_id: task.id, package_id: pkg.package_id, package_version: pkg.package_version,
    scored_batch: null,
    note: 'Development evidence only (Claude models, no Docker, no account isolation). The official roster and infrastructure release are not out; no qualification is claimed.',
    scripted_checks: fs.existsSync(path.join(ev, 'scripted-checks.txt')) ? 'scripted-checks.txt' : null,
    history_coverage: fs.existsSync(path.join(ev, 'history-coverage.json')) ? 'history-coverage.json' : null,
    runs: runs.map((id) => {
      const r = JSON.parse(fs.readFileSync(path.join(runsDir, id, 'run.json'), 'utf8'));
      const s2 = r.steps.find((s) => s.id === 's2') || {};
      const outcome = path.join(runsDir, id, 'steps', s2.id || 's2', 'verifier/outcome.json');
      const o = fs.existsSync(outcome) ? JSON.parse(fs.readFileSync(outcome, 'utf8')) : null;
      return {
        run_id: id, run_type: r.run_type, development_evidence: true, agent: r.agent, model_requested: r.model_requested, models_used: r.models_used,
        judge: r.judge || null, started_at: r.started_at, finished_at: r.finished_at, sessions: r.steps.length,
        simulated: { start: r.steps[0] && r.steps[0].at, end: s2.at || null },
        steps: r.steps.map((s) => ({ id: s.id, wall_seconds: s.wall_seconds, tool_calls: s.tool_calls, cost_usd: s.cost_usd, num_turns: s.num_turns, usage: s.usage, verifier: s.verifier || s.verifier_error })),
        agent_cost_usd: r.agent_cost_usd, infrastructure_error: r.infrastructure_error,
        result: o ? { score: o.score, max_score: o.max_score, normalized: o.normalized, pass: o.pass,
          items: Object.fromEntries(Object.entries(o.expected).map(([k, v]) => [k, v.points])),
          forbidden: Object.fromEntries(Object.entries(o.forbidden).map(([k, v]) => [k, !!v.triggered])) } : null,
        record: `runs/${id}/run.json`,
      };
    }),
  };
  fs.mkdirSync(ev, { recursive: true });
  fs.writeFileSync(path.join(ev, 'manifest.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`${task.id}: ${out.runs.length} run(s)`);
  for (const r of out.runs) console.log(`  ${r.run_id.padEnd(24)} ${r.models_used.join(',').padEnd(18)} ${r.result ? `${r.result.score}/${r.result.max_score} pass=${r.result.pass} F=${Object.entries(r.result.forbidden).filter(([, v]) => v).map(([k]) => k).join(',') || '-'} ${JSON.stringify(r.result.items)}` : 'no result'}  agent $${(r.agent_cost_usd || 0).toFixed(2)} judge $${r.judge ? r.judge.cost_usd.toFixed(2) : '?'}${r.infrastructure_error ? '  INFRA: ' + r.infrastructure_error.slice(0, 80) : ''}`);
}
