const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeQueueTracks, HOLD_MS } = require('../src/mini/queue-merge.js');

const list = (ids) => ids.split('').map((id) => ({ id }));
const ids = (r) => r.tracks.map((t) => t.id).join('');
const site = (tracks, current, vibe = true) => ({ ok: true, vibe, tracks: list(tracks), current: tracks.indexOf(current) });
const shown = (tracks, currentId, heldSince = 0) => ({ tracks: list(tracks), currentId, heldSince });
const at = (now, maxRows = 500) => ({ now, maxRows });

test('волна: сайт обрезал список — прежние песни остаются на месте', () => {
  const r = mergeQueueTracks(shown('abcdefg', 'b'), site('abc', 'b'), at(1000));
  assert.equal(ids(r), 'abcdefg');
  assert.equal(r.heldSince, 1000);
});

test('волна: играет уже следующая, новых ещё нет — всё ещё держим', () => {
  const r = mergeQueueTracks(shown('abcdefg', 'b', 1000), site('abc', 'c'), at(2000));
  assert.equal(ids(r), 'abcdefg');
  assert.equal(r.heldSince, 1000);
});

test('волна: пришли новые — старые несыгранные пропадают, а не уезжают наверх', () => {
  const r = mergeQueueTracks(shown('abcdefg', 'c', 1000), site('abcxyz', 'c'), at(2000));
  assert.equal(ids(r), 'abcxyz');
  assert.equal(r.heldSince, 0);
});

test('волна: сыгранное, которого у сайта уже нет, остаётся сверху', () => {
  const r = mergeQueueTracks(shown('pqabcd', 'b'), site('abcd', 'c'), at(0));
  assert.equal(ids(r), 'pqabcd');
});

test('волна: новые так и не пришли — показываем, что есть у сайта', () => {
  const r = mergeQueueTracks(shown('abcdefg', 'c', 1000), site('abc', 'c'), at(1000 + HOLD_MS));
  assert.equal(ids(r), 'abc');
  assert.equal(r.heldSince, 0);
});

test('альбом: при смене всё прежнее остаётся сверху, как раньше', () => {
  const r = mergeQueueTracks(shown('abcd', 'b'), site('xyz', 'x', false), at(0));
  assert.equal(ids(r), 'abcdxyz');
});

test('длина списка ограничена', () => {
  assert.equal(ids(mergeQueueTracks(shown('abcd', 'd'), site('xyz', 'x'), at(0, 5))), 'cdxyz');
  assert.equal(ids(mergeQueueTracks(shown('abcd', 'd'), site('xyz', 'x'), at(0, 3))), 'xyz');
});
