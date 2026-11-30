// The forwarder rules shared with Rust (spec 05.8), on names as a function
// writes them: the port's `forwarders.rs` tests.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Definitions, type Name } from '../../src/frontend/ts/forwarders.js';

const TARGET = 0;
const INNER = 9;
const SELF: Name = { kind: 'Parameter', local: 'local 0', isSelf: true };
const ID: Name = { kind: 'Parameter', local: 'local 1', isSelf: false };
const USE_SELF: Name = { kind: 'Value', local: 'local 0' };
const USE_ID: Name = { kind: 'Value', local: 'local 1' };
const CALL: Name = { kind: 'Function', item: TARGET };
const TYPE: Name = { kind: 'Type' };
const OTHER: Name = { kind: 'Other' };
const FIELD: Name = { kind: 'Field', item: INNER };

/** `target(this, id: Id): Out { .. }`, with a body of its own. */
function withTarget(): Definitions {
  const definitions = new Definitions();
  definitions.add(TARGET, true, [SELF, ID, TYPE, USE_SELF, FIELD, OTHER]);
  return definitions;
}

test('a call on a field of this that passes the parameters forwards', () => {
  const definitions = withTarget();
  // forwarder(id: Id): Out { return this.inner.target(id) }
  definitions.add(1, true, [SELF, ID, TYPE, USE_SELF, FIELD, CALL, USE_ID]);
  assert.deepEqual(definitions.forwardings(), [{ forwarder: 1, target: TARGET, fields: [INNER] }]);
});

test('a call that passes a field of this as an argument does not forward', () => {
  const definitions = withTarget();
  // bound(): Out { return this.target(this.inner) }
  definitions.add(1, true, [SELF, TYPE, USE_SELF, CALL, USE_SELF, FIELD]);
  assert.deepEqual(definitions.forwardings(), []);
});

test('a call that passes what no name shows does not forward', () => {
  const definitions = withTarget();
  // literal() { this.target(0) }
  definitions.add(1, true, [SELF, USE_SELF, CALL]);
  // projected(id: Id) { this.target(id.at) }
  definitions.add(2, true, [SELF, ID, USE_SELF, CALL, USE_ID, FIELD]);
  assert.deepEqual(definitions.forwardings(), []);
});

test('a body that computes, a second definition or a second call does not forward', () => {
  const definitions = withTarget();
  const forwarding = [SELF, ID, USE_SELF, CALL, USE_ID];
  definitions.add(1, false, forwarding);
  definitions.add(2, true, forwarding);
  definitions.add(2, true, forwarding);
  definitions.add(3, true, [...forwarding, { kind: 'Function', item: undefined }]);
  assert.deepEqual(definitions.forwardings(), []);
});
