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

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const webpack = require('webpack');
const { EmitIndexHtmlPlugin } = require('./emit-index-html-plugin.cjs');
const webpackConfig = require('../webpack.config.js');

test('the remote emits its index page', () => {
  const { plugins } = webpackConfig({}, { mode: 'production' });
  assert.equal(plugins.filter(plugin => plugin instanceof EmitIndexHtmlPlugin).length, 1);
});

test('the index page loads every entry file from the public path', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'emit-index-html-'));
  t.after(() => fs.rmSync(directory, { recursive: true }));
  const template = path.join(directory, 'template.html');
  fs.writeFileSync(path.join(directory, 'entry.js'), 'console.log(1);');
  fs.writeFileSync(template, '<head><title>t</title></head><body></body>');

  const stats = await new Promise((resolve, reject) =>
    webpack(
      {
        mode: 'production',
        context: directory,
        entry: { a: './entry.js', b: './entry.js' },
        output: { path: path.join(directory, 'dist'), publicPath: '/assets/react/' },
        plugins: [new EmitIndexHtmlPlugin(template)]
      },
      (error, result) => (error ? reject(error) : resolve(result))
    )
  );

  assert.equal(stats.hasErrors(), false);
  assert.equal(
    fs.readFileSync(path.join(directory, 'dist/index.html'), 'utf8'),
    '<head><title>t</title>' +
      '<script defer src="/assets/react/a.js"></script>' +
      '<script defer src="/assets/react/b.js"></script>' +
      '</head><body></body>'
  );
});
