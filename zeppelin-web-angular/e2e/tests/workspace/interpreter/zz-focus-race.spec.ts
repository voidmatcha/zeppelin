// TEMP: forces the ng-zorro modal host focus race. Not for merge.
import { Page } from '@playwright/test';
import { expect, openInterpreterPage, test } from '../../../models/interpreter-test.util';
import { InterpreterRepositoryModal } from '../../../models/interpreter-repository-modal';

// mode 'mid-fill': hold the modal host's first focus() and run it in a microtask right after the
// Repository id input gains focus, i.e. between Playwright fill's focus/select and its insertText.
// mode 'late': hold every host focus() for 800 ms, then run the last one.
const holdHostFocus = (page: Page, mode: 'mid-fill' | 'late') =>
  page.addInitScript(m => {
    const w = window as unknown as { __race: string[] };
    w.__race = [];
    const original = HTMLElement.prototype.focus;
    let released = false;
    let pending: (() => void) | null = null;
    HTMLElement.prototype.focus = function (this: HTMLElement, ...args: [FocusOptions?]) {
      if (!released && this.tagName === 'NZ-MODAL-CONTAINER') {
        w.__race.push('held');
        const first = pending === null;
        pending = () => original.apply(this, args);
        if (m === 'late' && first) {
          setTimeout(() => {
            released = true;
            w.__race.push('released-late');
            pending?.();
          }, 800);
        }
        return;
      }
      return original.apply(this, args);
    };
    document.addEventListener(
      'focusin',
      event => {
        const target = event.target as HTMLInputElement;
        if (m === 'mid-fill' && !released && pending && target.placeholder === 'Repository id') {
          released = true;
          const run = pending;
          queueMicrotask(() => {
            w.__race.push('released-mid-fill');
            run();
          });
        }
      },
      true
    );
  }, mode);

const raceLog = (page: Page) => page.evaluate(() => (window as unknown as { __race: string[] }).__race);

test.describe('ZZ focus race', () => {
  test('mid-fill host focus loses the typed id (old openCreateModal)', async ({ page }) => {
    await holdHostFocus(page, 'mid-fill');
    await openInterpreterPage(page);
    const modal = new InterpreterRepositoryModal(page);
    await modal.repositoryTrigger.click();
    await expect(page.getByTestId('interpreter-repositories')).toHaveCSS('opacity', '1');
    await modal.createRepositoryTag.click();
    await modal.idInput.waitFor({ state: 'visible' });

    await modal.idInput.fill('race-repository');
    await page.waitForTimeout(500);

    expect(await raceLog(page)).toContain('released-mid-fill');
    await expect(modal.dialog).toBeFocused();
    await expect(modal.idInput).toHaveValue('');
    await expect(modal.idInput).toHaveClass(/ng-pristine/);
    await expect(modal.idInput).toHaveClass(/ng-touched/);
  });

  test('late host focus: fixed openCreateModal waits, then the id is kept', async ({ page }) => {
    await holdHostFocus(page, 'late');
    await openInterpreterPage(page);
    const modal = new InterpreterRepositoryModal(page);
    await modal.openCreateModal();
    expect(await raceLog(page)).toContain('released-late');

    await modal.idInput.fill('race-repository');
    await page.waitForTimeout(500);
    await expect(modal.idInput).toHaveValue('race-repository');
    await expect(modal.idInput).toBeFocused();
  });
});
