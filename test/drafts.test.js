import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DraftBook, openDrafts, pageDrafts, needsGuard } from '../public/drafts.js';

const saved = { ok: true, kind: 'saved', status: 'saved', code: 200, reached: true };
const refused = { ok: false, kind: 'refused', code: 409, reached: true, error: 'Choose another day' };

test('open and dirty differ, comparisons are snapshots, retained notes survive page discard', () => {
  const tasks = new DraftBook('task', s => s);
  const reviews = new DraftBook('pair', s => s, true);
  const target = { scope: 'A', notes: ['first'] };
  const task = tasks.create('Log', target, 'first');
  const review = reviews.create('Log', { key: 'red+blue' }, '');
  target.notes.push('second');
  assert.deepEqual(task.target.notes, ['first']);
  assert.equal(tasks.find('Log', t => t.scope === 'A'), task);
  assert.equal(tasks.find('Other'), undefined);
  assert.equal(needsGuard(), false);
  task.update('changed');
  assert.equal(needsGuard(), true);
  task.update('first');
  assert.equal(needsGuard(), false);
  review.update('for later');
  pageDrafts().forEach(d => d.discard());
  assert.deepEqual(openDrafts(), [review]);
  assert.equal(needsGuard(), true);
  assert.equal(review.copy(), 'for later');
  review.discard();
  assert.equal(needsGuard(), false);
});

test('two adds on the same note can share a target and retire independently', () => {
  const forms = new DraftBook('ability', v => v.note);
  const initial = { note: 'suggested' };
  const a = forms.create('Mira', null, initial);
  const b = forms.create('Mira', null, initial);
  initial.note = 'overwritten';
  assert.notEqual(a.serial, b.serial);
  assert.equal(a.value.note, 'suggested');
  a.begin()(refused);
  assert.equal(a.guarded, true);
  assert.equal(a.issue, 'Not saved. ' + refused.error);
  b.begin()(saved);
  assert.deepEqual([...forms.entries], [a]);
  a.update({ note: 'corrected' });
  assert.equal(a.issue, '');
  a.discard();
  assert.equal(openDrafts().length, 0);
});

test('completion is single-use and tied to the submitted instance and input version', () => {
  const forms = new DraftBook('bullet', s => s);
  const a = forms.create('Log', { scope: 'same' }, 'old');
  a.update('sent');
  const finish = a.begin();
  assert.equal(a.pending, true);
  assert.throws(() => a.begin(), /busy/);
  assert.equal(a.discard(), false);
  a.update('newer');
  finish(saved);
  assert.equal(a.open, true);
  assert.equal(a.pending, false);
  assert.equal(a.uncertain, true);
  assert.equal(a.value, 'newer');
  assert.equal(a.failure.kind, 'changed-input');
  assert.equal(a.discard(), true);
  const reopened = forms.create('Log', { scope: 'same' }, 'sent');
  reopened.update('another');
  finish(refused);
  assert.equal(reopened.issue, '');
  assert.equal(reopened.value, 'another');
  reopened.discard();
  assert.deepEqual(openDrafts(), []);
});
