/*
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

interface Hub {
  Config(config: unknown): void;
  Queue(...callbacks: unknown[]): Promise<unknown>;
}

const typesetPromise = vi.fn();
const hub = () => (window as unknown as { MathJax: { Hub: Hub } }).MathJax.Hub;
let scripts: string[];

beforeEach(async () => {
  vi.resetModules();
  scripts = [];
  typesetPromise.mockReset().mockResolvedValue(undefined);
  // Stands in for the MathJax script, which replaces its configuration with the API.
  vi.spyOn(document.head, 'appendChild').mockImplementation(node => {
    const script = node as unknown as HTMLScriptElement;
    scripts.push(script.src);
    Object.assign(window, { MathJax: { startup: { promise: Promise.resolve() }, typesetPromise } });
    queueMicrotask(() => script.onload?.(new Event('load')));
    return node;
  });
  (await import('./load-math-jax')).provideLegacyMathJaxHub();
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as unknown as { MathJax?: unknown }).MathJax;
});

it('accepts a configuration without loading MathJax', async () => {
  hub().Config({ SVG: { font: 'STIX-Web' } });
  await hub().Queue(() => undefined);
  expect(scripts).toEqual([]);
});

it('typesets a queued element and keeps the hub after MathJax has loaded', async () => {
  const element = document.createElement('div');
  await hub().Queue(['Typeset', hub(), element]);
  expect(scripts).toHaveLength(1);
  expect(typesetPromise).toHaveBeenCalledWith([element]);
  await hub().Queue(['Typeset', hub(), [element]]);
  expect(typesetPromise).toHaveBeenCalledTimes(2);
  expect(scripts).toHaveLength(1);
});

it('runs callbacks in order and past a failed one', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const calls: unknown[] = [];
  const target = {
    name: 'target',
    add(this: { name: string }, value: number) {
      calls.push(this.name, value);
    }
  };
  await hub().Queue(
    () => calls.push('first'),
    () => {
      throw new Error('broken');
    },
    ['add', target, 1],
    [target, target.add, 2],
    [(value: number) => calls.push(value), 3]
  );
  expect(calls).toEqual(['first', 'target', 1, 'target', 2, 3]);
  expect(error).toHaveBeenCalledTimes(1);
});
