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

export interface MathJaxApi {
  startup: { promise: Promise<unknown> };
  typesetPromise(elements: HTMLElement[]): Promise<unknown>;
  typesetClear(elements: HTMLElement[]): void;
}

let loading: Promise<MathJaxApi> | null = null;

const load = async (): Promise<MathJaxApi> => {
  // Everything is served locally, so point MathJax at the copied files instead of its CDN.
  const root = `${window.location.origin}${window.location.pathname.replace(/\/$/, '')}/mathjax`;
  const global = window as unknown as { MathJax: unknown };
  global.MathJax = {
    Hub: legacyHub,
    loader: { paths: { mathjax: root, fonts: `${root}/fonts` } },
    tex: {
      inlineMath: [['\\(', '\\)']],
      displayMath: [
        ['$$', '$$'],
        ['\\[', '\\]']
      ],
      processEscapes: true
    },
    startup: { typeset: false }
  };
  const script = document.createElement('script');
  script.src = `${root}/tex-chtml.js`;
  await new Promise<void>((resolve, reject) => {
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${script.src}`));
    document.head.appendChild(script);
  });
  // MathJax replaces its configuration with the API.
  const mathJax = global.MathJax as MathJaxApi;
  Object.assign(mathJax, { Hub: legacyHub });
  await mathJax.startup.promise;
  return mathJax;
};

/** Loads MathJax the first time an output contains math. A failed load is tried again for the next output. */
export const loadMathJax = (): Promise<MathJaxApi> => {
  loading ??= load().catch(error => {
    loading = null;
    throw error;
  });
  return loading;
};

type HubCallback = (() => unknown) | unknown[];

const runHubCallback = (callback: HubCallback): unknown => {
  if (typeof callback === 'function') {
    return callback();
  }
  const [first, second, ...rest] = callback;
  if (typeof first === 'function') {
    return first(...callback.slice(1));
  }
  // ['method', object, ...data] or [object, function, ...data]
  const [target, method] = typeof first === 'string' ? [second as Record<string, unknown>, first] : [first, second];
  const fn = typeof method === 'string' ? (target as Record<string, unknown>)[method] : method;
  return (fn as (...data: unknown[]) => unknown).apply(target, rest);
};

let hubQueue: Promise<unknown> = Promise.resolve();

/**
 * The part of the MathJax 2 API that saved notes and the output of older libraries, such as plotly, call from
 * scripts. It does not load MathJax until something is typeset.
 */
const legacyHub = {
  config: { menuSettings: { renderer: 'CHTML' } },
  Config: () => undefined,
  Configured: () => undefined,
  setRenderer: () => undefined,
  Typeset: async (target?: string | HTMLElement | Array<string | HTMLElement> | null, callback?: HubCallback) => {
    const outputs = () => Array.from(document.querySelectorAll<HTMLElement>('[zeppelin-math-jax]'));
    const elements = (target ? (Array.isArray(target) ? target : [target]) : outputs())
      .map(item => (typeof item === 'string' ? document.getElementById(item) : item))
      .filter((item): item is HTMLElement => !!item);
    await (await loadMathJax()).typesetPromise(elements);
    return callback && runHubCallback(callback);
  },
  Queue: (...callbacks: HubCallback[]) => {
    for (const callback of callbacks) {
      // A failed callback must not stop the ones of other outputs.
      hubQueue = hubQueue.then(() => runHubCallback(callback)).catch(error => console.error(error));
    }
    return hubQueue;
  }
};

export const provideLegacyMathJaxHub = (): void => {
  (window as unknown as { MathJax: unknown }).MathJax = { Hub: legacyHub };
};
