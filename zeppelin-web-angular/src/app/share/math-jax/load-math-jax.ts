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
