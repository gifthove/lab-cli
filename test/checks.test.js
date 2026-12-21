import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateChecks } from '../src/domain/checks.js';

const ready = {
  sbxInstalled: true,
  gitInstalled: true,
  nodeVersion: '20.0.0',
  signedIn: true,
  networkPreset: 'balanced',
  anthropicKeyStored: false,
};

const evaluate = (changes) => evaluateChecks({ ...ready, ...changes });
const failed = (outcome) => outcome.checks.filter((check) => !check.ok).map((check) => check.name);

test('a ready machine passes every check', () => {
  const outcome = evaluate({});
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.checks, [
    { name: 'sbx', ok: true },
    { name: 'git', ok: true },
    { name: 'node', ok: true },
    { name: 'sbx sign-in', ok: true },
    { name: 'network preset', ok: true },
  ]);
  assert.deepEqual(outcome.advisories, []);
});

test('each problem fails only its own check, with a one-line fix', () => {
  const cases = [
    [{ gitInstalled: false }, 'git'],
    [{ nodeVersion: '19.9.0' }, 'node'],
    [{ signedIn: false }, 'sbx sign-in'],
    [{ networkPreset: 'open' }, 'network preset'],
  ];
  for (const [changes, name] of cases) {
    const outcome = evaluate(changes);
    assert.equal(outcome.ok, false);
    assert.deepEqual(failed(outcome), [name]);
    assert.match(outcome.checks.find((check) => !check.ok).fix, /^[^\n]+$/);
  }
});

test('a check that could not be completed fails', () => {
  assert.deepEqual(failed(evaluate({ signedIn: null })), ['sbx sign-in']);
  assert.deepEqual(failed(evaluate({ networkPreset: null })), ['network preset']);
  assert.deepEqual(failed(evaluate({ networkPreset: 'something-new' })), ['network preset']);
  assert.deepEqual(failed(evaluate({ nodeVersion: 'unknown' })), ['node']);
  assert.deepEqual(failed(evaluate({ anthropicKeyStored: null })), ['secret store']);
  assert.equal(evaluateChecks({}).ok, false);
});

test('Node 20 and later pass, and so does Locked Down', () => {
  for (const nodeVersion of ['20.0.0', '24.1.0', '100.0.0']) assert.equal(evaluate({ nodeVersion }).ok, true);
  assert.equal(evaluate({ networkPreset: 'locked-down' }).ok, true);
});

test('a missing sbx fails every check that needs it and points to the sbx fix', () => {
  const outcome = evaluate({ sbxInstalled: false, signedIn: null, networkPreset: null, anthropicKeyStored: null });
  assert.deepEqual(failed(outcome), ['sbx', 'sbx sign-in', 'network preset', 'secret store']);
  const fixes = new Set(outcome.checks.filter((check) => !check.ok).map((check) => check.fix));
  assert.equal(fixes.size, 1);
});

test('a stored key gives an advisory without changing the outcome', () => {
  const outcome = evaluate({ anthropicKeyStored: true });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.advisories.length, 1);
  assert.match(outcome.advisories[0].message, /override your Claude subscription/);
  assert.match(outcome.advisories[0].fix, /^if it is an API key, run "sbx secret rm anthropic"/);
});
