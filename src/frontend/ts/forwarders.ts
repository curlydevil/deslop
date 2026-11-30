// Forwarders: functions whose body only calls one other function and passes
// their own parameters on (spec 05.8, as the port shares it with Rust). A
// forwarder's names, in order, are its signature's parameters and types,
// then one call to a function of the project's whose arguments are its
// parameters and whose receiver is one of them or a field path of `this`,
// and nothing else. Calling on a field of `this` hands that field out for
// the call, as `this.inner.push(item)` does `inner`. A function that passes
// a field of `this` as an argument is no forwarder: it decides something
// its callers do not.

import type { ItemId } from '../../model/model.js';
import { compareLists, compareNumbers } from '../../order.js';

/** A name written in a function, as far as forwarders are told by it. */
export type Name =
  /** The definition of one of the function's parameters; `local` is what tells it from others. */
  | { kind: 'Parameter'; local: unknown; isSelf: boolean }
  /** A use of a local value: a parameter or a variable. */
  | { kind: 'Value'; local: unknown }
  /** What signatures and paths name: a type, a type parameter, a namespace. */
  | { kind: 'Type' }
  /** A field of the project's. */
  | { kind: 'Field'; item: ItemId }
  /** A function, if it is one of the project's. */
  | { kind: 'Function'; item: ItemId | undefined }
  /** Anything else, and the definition of anything but a parameter. */
  | { kind: 'Other' };

/** A forwarder, the function it calls, and the fields of `this` it calls it on. */
export interface Forwarding {
  forwarder: ItemId;
  target: ItemId;
  fields: ItemId[];
}

interface Summary {
  parameters: number;
  call: Call | undefined;
}

interface Call {
  target: ItemId;
  operands: number;
  /** The fields of `this` its receiver goes through. */
  fields: ItemId[];
}

export class Definitions {
  /** `undefined` for a function defined more than once: no one body describes it. */
  private readonly functions = new Map<ItemId, Summary | undefined>();

  /**
   * One definition of `function_`, from the names it writes after its own.
   * Only a function that `mayForward` can be a forwarder.
   */
  add(function_: ItemId, mayForward: boolean, names: readonly Name[]): void {
    const summary = read(function_, mayForward, names);
    this.functions.set(function_, this.functions.has(function_) ? undefined : summary);
  }

  /**
   * Each forwarder, in order, with the function it calls. Its call passes as
   * many operands as that function has parameters: a call that seems to pass
   * fewer passes something no name shows, such as a literal.
   */
  forwardings(): Forwarding[] {
    const links: Forwarding[] = [];
    for (const [forwarder, summary] of this.functions) {
      const call = summary?.call;
      if (call === undefined) continue;
      if (this.functions.get(call.target)?.parameters === call.operands) {
        links.push({ forwarder, target: call.target, fields: [...call.fields] });
      }
    }
    return links.sort(
      (a, b) =>
        compareNumbers(a.forwarder, b.forwarder) ||
        compareNumbers(a.target, b.target) ||
        compareLists(a.fields, b.fields, compareNumbers),
    );
  }
}

function read(itself: ItemId, mayForward: boolean, names: readonly Name[]): Summary {
  let signature = 0;
  while (signature < names.length && (names[signature]!.kind === 'Parameter' || names[signature]!.kind === 'Type')) {
    signature++;
  }
  const parameters: { local: unknown; isSelf: boolean }[] = [];
  for (const name of names.slice(0, signature)) {
    if (name.kind === 'Parameter') parameters.push({ local: name.local, isSelf: name.isSelf });
  }
  const call = mayForward ? onlyCall(itself, parameters, names.slice(signature)) : undefined;
  return { parameters: parameters.length, call };
}

/** The call `body` makes, if making it is all `body` does. */
function onlyCall(
  itself: ItemId,
  parameters: readonly { local: unknown; isSelf: boolean }[],
  body: readonly Name[],
): Call | undefined {
  const at = body.findIndex((name) => name.kind === 'Function');
  if (at < 0) return undefined;
  const called = body[at]!;
  if (called.kind !== 'Function' || called.item === undefined) return undefined;
  const receiver = operands(parameters, body.slice(0, at));
  const passed = operands(parameters, body.slice(at + 1));
  if (receiver === undefined || passed === undefined) return undefined;
  if (called.item === itself || receiver.count > 1 || passed.fields.length > 0) return undefined;
  return { target: called.item, operands: receiver.count + passed.count, fields: receiver.fields };
}

/**
 * How many operands `names` are and the fields their paths go through, if
 * each is a parameter or a field path of `this`.
 */
function operands(
  parameters: readonly { local: unknown; isSelf: boolean }[],
  names: readonly Name[],
): { count: number; fields: ItemId[] } | undefined {
  let count = 0;
  const fields: ItemId[] = [];
  let inSelf = false;
  for (const name of names) {
    if (name.kind === 'Value') {
      const parameter = parameters.find((each) => each.local === name.local);
      if (parameter === undefined) return undefined;
      count++;
      inSelf = parameter.isSelf;
    } else if (name.kind === 'Field' && inSelf) {
      fields.push(name.item);
    } else {
      return undefined;
    }
  }
  return { count, fields };
}
