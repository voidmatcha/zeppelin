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

const fs = require('node:fs');

// Writes the HTML template with a script tag for every entry file. This is all the remote needs from
// html-webpack-plugin, whose html-minifier-terser dependency has advisories without a fixed release.
class EmitIndexHtmlPlugin {
  constructor(template) {
    this.template = template;
  }

  apply(compiler) {
    const { Compilation, sources } = compiler.webpack;
    compiler.hooks.thisCompilation.tap('EmitIndexHtmlPlugin', compilation => {
      compilation.fileDependencies.add(this.template);
      const stage = Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_INLINE;
      compilation.hooks.processAssets.tap({ name: 'EmitIndexHtmlPlugin', stage }, () => {
        const files = new Set([...compilation.entrypoints.values()].flatMap(entry => entry.getFiles()));
        const tags = [...files]
          .filter(file => file.endsWith('.js'))
          .map(file => `<script defer src="${compilation.outputOptions.publicPath}${file}"></script>`)
          .join('');
        const html = fs.readFileSync(this.template, 'utf8').replace('</head>', () => `${tags}</head>`);
        compilation.emitAsset('index.html', new sources.RawSource(html));
      });
    });
  }
}

module.exports = { EmitIndexHtmlPlugin };
