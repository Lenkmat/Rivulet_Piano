import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { GRID_NOTES, VOICES } from '../src/audio/synth.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sampleRoot = path.join(root, 'public', 'samples');

const CREDIT_PATTERNS = {
  salamander: [/Alexander Holm/, /Salamander Grand Piano/, /CC BY 3\.0/],
  kawai: [/Versilian/, /VCSL/, /CC0/],
  meta: [/Meta Open Sound/, /CC0/],
  ydp: [/Zenph/, /OLPC/, /FreePats/, /CC BY 3\.0/]
};

test('voice metadata is complete and playable', () => {
  assert.deepEqual(Object.keys(VOICES), ['salamander', 'kawai', 'meta', 'ydp']);
  assert.deepEqual(VOICES.salamander.notes, GRID_NOTES);
  assert.equal(VOICES.salamander.license, 'CC BY 3.0');
  assert.equal(VOICES.kawai.license, 'CC0 1.0');
  assert.equal(VOICES.meta.license, 'CC0 1.0');
  assert.equal(VOICES.ydp.license, 'CC BY 3.0');

  for (const voice of Object.values(VOICES)) {
    assert.ok(voice.id === voice.id.toLowerCase());
    assert.ok(voice.name.length > 2, voice.id);
    assert.ok(voice.model.length > 1, voice.id);
    assert.ok(voice.credit.length > 2, voice.id);
    assert.match(voice.source, /^https:\/\//, voice.id);
    assert.ok(Number.isFinite(voice.gain) && voice.gain > 0, voice.id);
    assert.ok(Array.isArray(voice.notes) && voice.notes.length >= 24, voice.id);

    let previous = 0;
    const names = new Set();
    for (const [name, midi] of voice.notes) {
      assert.match(name, /^[A-G][#s]?-?\d$/, `${voice.id} note name ${name}`);
      assert.ok(!names.has(name), `${voice.id} duplicate ${name}`);
      names.add(name);
      assert.ok(Number.isInteger(midi), `${voice.id} ${name} midi`);
      assert.ok(midi > previous, `${voice.id} notes must ascend`);
      assert.ok(midi >= 21 && midi <= 108, `${voice.id} ${name} out of range`);
      previous = midi;
    }
  }

  assert.equal(VOICES.salamander.notes.length, 30);
  assert.equal(VOICES.salamander.notes[0][1], 21);
  assert.equal(VOICES.salamander.notes.at(-1)[1], 108);
  for (let i = 1; i < VOICES.salamander.notes.length; i++) {
    assert.equal(VOICES.salamander.notes[i][1] - VOICES.salamander.notes[i - 1][1], 3);
  }
});

test('every voice has its OGG samples and license credits', () => {
  for (const voice of Object.values(VOICES)) {
    const dir = path.join(sampleRoot, voice.id);
    assert.ok(fs.existsSync(dir), `missing samples/${voice.id}`);

    const credits = fs.readFileSync(path.join(dir, 'CREDITS.txt'), 'utf8');
    for (const pattern of CREDIT_PATTERNS[voice.id]) {
      assert.match(credits, pattern, `${voice.id} credits missing ${pattern}`);
    }
    assert.match(credits, /https?:\/\//, `${voice.id} credits missing source url`);

    const expected = voice.notes.map(([name]) => `${name}.ogg`).sort();
    const actual = fs.readdirSync(dir).filter((name) => name.endsWith('.ogg')).sort();
    assert.deepEqual(actual, expected, `${voice.id} file list`);

    for (const [name] of voice.notes) {
      const bytes = fs.readFileSync(path.join(dir, `${name}.ogg`));
      assert.ok(bytes.length > 8192, `${voice.id}/${name}.ogg is too small`);
      assert.equal(bytes.subarray(0, 4).toString('ascii'), 'OggS', `${voice.id}/${name}.ogg`);
    }
  }
});
