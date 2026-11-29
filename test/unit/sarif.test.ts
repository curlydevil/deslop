import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Diagnostic } from '../../src/lints/diagnostic.js';
import { LINTS } from '../../src/lints/diagnostic.js';
import { artifactUri, FINGERPRINT, renderSarif, SARIF_VERSION, SCHEMA } from '../../src/output/sarif.js';
import { TOOL, VERSION } from '../../src/tool.js';

test('artifact paths are relative URIs', () => {
  for (const [file, expected] of [
    ['src/plain.ts', 'src/plain.ts'],
    ['src/course notes.ts', 'src/course%20notes.ts'],
    ['src/course#notes.ts', 'src/course%23notes.ts'],
    ['src/already%20.ts', 'src/already%2520.ts'],
    ['src\\café.ts', 'src/caf%C3%A9.ts'],
  ]) {
    assert.equal(artifactUri(file!), expected, file);
  }
});

test('no reports still make a valid envelope with every rule', () => {
  const value = JSON.parse(renderSarif([]));
  assert.equal(value.$schema, SCHEMA);
  assert.equal(value.version, SARIF_VERSION);
  assert.equal(value.runs.length, 1);
  const driver = value.runs[0].tool.driver;
  assert.equal(driver.name, TOOL);
  assert.equal(driver.version, VERSION);
  assert.equal(driver.rules.length, LINTS.length);
  assert.deepEqual(
    driver.rules.map((rule: { id: string }) => rule.id),
    [...LINTS],
  );
  assert.equal(driver.rules[0].defaultConfiguration.level, 'error');
  assert.deepEqual(value.runs[0].results, []);
});

test('a report maps to its rule, location, fingerprint, notes and related locations', () => {
  const diagnostic: Diagnostic = {
    lint: 'module-cycle',
    key: 'net::kinds,net::socket',
    message: '2 modules in `net` use each other in a circle',
    location: { file: 'src\\kinds.ts', line: 10 },
    notes: ['src/kinds.ts:10:1: `kinds` uses `socket` by 1 item: LIMIT'],
    picture: {
      kind: 'Circle',
      steps: [
        { member: 'kinds', site: { file: 'src/kinds.ts', line: 10 }, uses: 'Stream::new uses LIMIT' },
        { member: 'socket', site: { file: 'src/socket.ts', line: 5 }, uses: 'listen uses Stream' },
      ],
      rest: undefined,
    },
  };
  const result = JSON.parse(renderSarif([diagnostic])).runs[0].results[0];
  assert.equal(result.ruleId, 'module-cycle');
  assert.equal(result.ruleIndex, 0);
  assert.equal(result.level, 'error');
  assert.equal(
    result.message.text,
    '2 modules in `net` use each other in a circle\nsrc/kinds.ts:10:1: `kinds` uses `socket` by 1 item: LIMIT',
  );
  assert.equal(result.partialFingerprints[FINGERPRINT], 'net::kinds,net::socket');
  assert.equal(result.locations[0].physicalLocation.artifactLocation.uri, 'src/kinds.ts');
  assert.equal(result.locations[0].physicalLocation.region.startLine, 10);
  assert.equal(result.locations[0].physicalLocation.region.startColumn, 1);
  assert.equal(result.relatedLocations.length, 2);
  assert.equal(result.relatedLocations[0].id, 1);
  assert.equal(result.relatedLocations[0].message.text, '`kinds`: Stream::new uses LIMIT');
  assert.equal(result.relatedLocations[1].physicalLocation.artifactLocation.uri, 'src/socket.ts');
});

test('a report without a location has no locations field', () => {
  const diagnostic: Diagnostic = {
    lint: 'shallow-module',
    key: 'app::store',
    message: '`app::store` is shallow',
    location: undefined,
    notes: [],
    picture: { kind: 'Lists', shown: 9, hidden: 2, lists: [] },
  };
  const result = JSON.parse(renderSarif([diagnostic])).runs[0].results[0];
  assert.equal(result.locations, undefined);
  assert.equal(result.relatedLocations, undefined);
  assert.equal(result.ruleIndex, LINTS.indexOf('shallow-module'));
});
