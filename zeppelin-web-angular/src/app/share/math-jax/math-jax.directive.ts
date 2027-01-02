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

import { AfterViewChecked, Directive, ElementRef, NgZone, OnDestroy } from '@angular/core';

import { loadMathJax, MathJaxApi } from './load-math-jax';

const TEX_PATTERN = /\\\(|\\\[|\$\$|\\begin\{|\\(?:eq)?ref\{/;

@Directive({
  selector: '[zeppelin-math-jax]',
  standalone: false
})
export class MathJaxDirective implements AfterViewChecked, OnDestroy {
  private typesetting = false;
  private checkedWhileTypesetting = false;
  private destroyed = false;
  private mathJax: MathJaxApi | null = null;

  constructor(
    private el: ElementRef<HTMLElement>,
    private ngZone: NgZone
  ) {}

  ngAfterViewChecked(): void {
    if (this.typesetting) {
      this.checkedWhileTypesetting = true;
      return;
    }
    const element = this.el.nativeElement;
    if (!TEX_PATTERN.test(element.textContent ?? '')) {
      return;
    }
    this.typesetting = true;
    // Typesetting resolves promises. Inside the zone each one would check the view and typeset again.
    this.ngZone.runOutsideAngular(() => this.typeset(element));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.mathJax?.typesetClear([this.el.nativeElement]);
  }

  private async typeset(element: HTMLElement): Promise<void> {
    try {
      const mathJax = await loadMathJax();
      if (!this.destroyed) {
        this.mathJax = mathJax;
        await mathJax.typesetPromise([element]);
      }
    } catch (error) {
      console.error('Failed to typeset math', error);
    } finally {
      this.typesetting = false;
      if (this.checkedWhileTypesetting && !this.destroyed) {
        this.checkedWhileTypesetting = false;
        this.ngAfterViewChecked();
      }
    }
  }
}
