// Strongly connected components: the sets of nodes in which each reaches
// every other (Tarjan's algorithm, with a stack of its own instead of
// recursion, so a long chain cannot overflow the call stack).

import { compareLists, compareNumbers } from '../order.js';

/**
 * Each component of two or more nodes, sorted, in order of their first node.
 * `edges[node]` are the nodes `node` reaches in one step.
 */
export function circles(edges: readonly (readonly number[])[]): number[][] {
  const UNSEEN = -1;
  const count = edges.length;
  const index = new Array<number>(count).fill(UNSEEN);
  const low = new Array<number>(count).fill(0);
  const onStack = new Array<boolean>(count).fill(false);
  const stack: number[] = [];
  const found: number[][] = [];
  let next = 0;
  const visit = (node: number) => {
    index[node] = next;
    low[node] = next;
    next += 1;
    stack.push(node);
    onStack[node] = true;
  };
  for (let start = 0; start < count; start++) {
    if (index[start] !== UNSEEN) continue;
    // Each entry: a node, and the next of its edges to follow.
    const work: [number, number][] = [[start, 0]];
    visit(start);
    while (work.length > 0) {
      const top = work[work.length - 1] as [number, number];
      const [node, edge] = top;
      const out = edges[node] as readonly number[];
      if (edge < out.length) {
        top[1] += 1;
        const to = out[edge] as number;
        if (index[to] === UNSEEN) {
          visit(to);
          work.push([to, 0]);
        } else if (onStack[to]) {
          low[node] = Math.min(low[node] as number, index[to] as number);
        }
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent !== undefined) {
        low[parent[0]] = Math.min(low[parent[0]] as number, low[node] as number);
      }
      if (low[node] === index[node]) {
        const component: number[] = [];
        for (;;) {
          const member = stack.pop() as number;
          onStack[member] = false;
          component.push(member);
          if (member === node) break;
        }
        if (component.length > 1) {
          component.sort(compareNumbers);
          found.push(component);
        }
      }
    }
  }
  found.sort((a, b) => compareLists(a, b, compareNumbers));
  return found;
}
