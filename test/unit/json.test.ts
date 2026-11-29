import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Diagnostic } from '../../src/lints/diagnostic.js';
import { renderJson, stringify } from '../../src/output/json.js';

const cycle: Diagnostic = {
  lint: 'module-cycle',
  key: 'net::kinds,net::socket',
  message: '2 modules in `net` use each other in a circle',
  location: { file: 'src/kinds.ts', line: 10 },
  notes: ['members: kinds, socket'],
  picture: { kind: 'Circle', steps: [], rest: undefined },
};

test('reports are written with sorted keys, as the original writes them', () => {
  assert.equal(
    renderJson([cycle, { ...cycle, location: undefined, notes: [] }], 1, 'debt.allow'),
    `{
  "allow_path": "debt.allow",
  "count": 2,
  "diagnostics": [
    {
      "file": "src/kinds.ts",
      "key": "net::kinds,net::socket",
      "line": 10,
      "lint": "module-cycle",
      "message": "2 modules in \`net\` use each other in a circle",
      "notes": [
        "members: kinds, socket"
      ]
    },
    {
      "file": null,
      "key": "net::kinds,net::socket",
      "line": null,
      "lint": "module-cycle",
      "message": "2 modules in \`net\` use each other in a circle",
      "notes": []
    }
  ],
  "fixed_allowed": 1,
  "ok": false
}
`,
  );
});

test('a clean run is ok, and says no allow path when none was given', () => {
  const value = JSON.parse(renderJson([], 0, undefined));
  assert.deepEqual(value, { count: 0, diagnostics: [], fixed_allowed: 0, ok: true });
});

test('keys are sorted at every depth, and text is not escaped beyond JSON', () => {
  assert.equal(stringify({ b: { d: 1, c: [{ f: 'ş·₺', e: null }] }, a: true }), `{
  "a": true,
  "b": {
    "c": [
      {
        "e": null,
        "f": "ş·₺"
      }
    ],
    "d": 1
  }
}
`);
});
