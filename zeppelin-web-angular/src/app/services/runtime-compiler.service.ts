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

// Registers the JIT compiler. Production bundles drop it unless it is imported.
// eslint-disable-next-line import/no-unassigned-import
import '@angular/compiler';
import { ChangeDetectionStrategy, Component, Injectable, NgModule, reflectComponentType, Type } from '@angular/core';

import { RuntimeDynamicModuleModule } from '@zeppelin/core';
import { NgZService } from './ng-z.service';

export class DynamicTemplate {
  constructor(
    public readonly template: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    public readonly component: Type<any>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    public readonly module: Type<any>
  ) {}
}

export class DynamicTemplateError {
  constructor(public message: string) {}
}

// Angular keeps the module of a component that failed to compile in a global queue and reports the same
// error again for the next component. Compile an empty one to take that error here.
const discardFailedModule = () => {
  try {
    reflectComponentType(Component({ template: '' })(class EmptyComponent {}));
  } catch {
    // Already reported by the caller.
  }
};

@Injectable({
  providedIn: 'root'
})
export class RuntimeCompilerService {
  constructor(private ngZService: NgZService) {}

  public async createAndCompileTemplate(paragraphId: string, template: string): Promise<DynamicTemplate> {
    const ngZService = this.ngZService;
    const dynamicComponent = Component({
      template,
      selector: `dynamic-${paragraphId}`,
      standalone: false,
      // Server pushes mutate the component directly, so it must not use the OnPush default.
      changeDetection: ChangeDetectionStrategy.Eager
    })(
      class DynamicTemplateComponent {
        z = {
          set: (key: string, value: unknown, id: string) => ngZService.setContextValue(key, value, id),
          unset: (key: string, id: string) => ngZService.unsetContextValue(key, id),
          run: (id: string) => ngZService.runParagraph(id)
        };

        readonly #releaseContext: () => void;

        constructor() {
          this.#releaseContext = ngZService.bindParagraphContext(paragraphId, this as Record<string, unknown>);
          Object.freeze(this.z);
        }

        ngOnDestroy() {
          this.#releaseContext();
        }
      }
    );
    const dynamicModule = NgModule({
      declarations: [dynamicComponent],
      exports: [dynamicComponent],
      imports: [RuntimeDynamicModuleModule]
    })(class DynamicModule {});

    try {
      // Angular compiles lazily. Do it here to report template errors, and before anything asynchronous:
      // a concurrent broken template would otherwise fail this one too.
      reflectComponentType(dynamicComponent);
      return new DynamicTemplate(template, dynamicComponent, dynamicModule);
    } catch (e) {
      discardFailedModule();
      throw new DynamicTemplateError(`${e}`);
    }
  }
}
