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

import { ChangeDetectionStrategy, Component, NgZone, provideZoneChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMathJax } from './load-math-jax';
import { MathJaxDirective } from './math-jax.directive';

vi.mock('./load-math-jax');

@Component({
  standalone: false,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<div zeppelin-math-jax [textContent]="text"></div>'
})
class HostComponent {
  text = '';
}

describe('MathJaxDirective', () => {
  const typesetPromise = vi.fn();
  const typesetClear = vi.fn();
  const zones: boolean[] = [];

  const render = (text: string) => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.text = text;
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    zones.length = 0;
    typesetPromise.mockReset().mockImplementation(async ([element]: HTMLElement[]) => {
      zones.push(NgZone.isInAngularZone());
      element.textContent = 'rendered';
    });
    typesetClear.mockReset();
    vi.mocked(loadMathJax)
      .mockReset()
      .mockResolvedValue({ startup: { promise: Promise.resolve() }, typesetPromise, typesetClear });
    TestBed.configureTestingModule({
      declarations: [HostComponent, MathJaxDirective],
      providers: [provideZoneChangeDetection()]
    });
  });

  it.each(['\\(x\\)', '\\[x\\]', '$$x$$', '\\begin{align}x\\end{align}'])(
    'typesets %s outside the zone',
    async text => {
      const fixture = render(text);
      await vi.waitFor(() => expect(typesetPromise).toHaveBeenCalledTimes(1));
      expect(typesetPromise).toHaveBeenCalledWith([fixture.nativeElement.querySelector('div')]);
      expect(zones).toEqual([false]);
    }
  );

  it('does not load MathJax for output without math', async () => {
    render('costs $5');
    await new Promise(resolve => setTimeout(resolve));
    expect(loadMathJax).not.toHaveBeenCalled();
  });

  it('typesets content that arrives while it is typesetting', async () => {
    let finish!: () => void;
    typesetPromise.mockImplementationOnce(() => new Promise<void>(resolve => (finish = resolve)));
    const fixture = render('\\(x\\)');
    await vi.waitFor(() => expect(typesetPromise).toHaveBeenCalledTimes(1));
    fixture.componentInstance.text = '\\(y\\)';
    fixture.detectChanges();
    expect(typesetPromise).toHaveBeenCalledTimes(1);
    finish();
    await vi.waitFor(() => expect(typesetPromise).toHaveBeenCalledTimes(2));
  });

  it('releases the math of a destroyed output', async () => {
    const fixture = render('\\(x\\)');
    await vi.waitFor(() => expect(typesetPromise).toHaveBeenCalledTimes(1));
    const element = fixture.nativeElement.querySelector('div');
    fixture.destroy();
    expect(typesetClear).toHaveBeenCalledWith([element]);
  });
});
