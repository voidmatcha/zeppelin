// TEMP: forces ng-zorro's deferred modal focus to land in the middle of Playwright fill() for the
// other input modals. Not for merge.
import { expect, Locator, Page, test } from '@playwright/test';
import { FolderRenamePage } from '../../models/folder-rename-page';
import { HomePage } from '../../models/home-page';
import { NoteImportModal } from '../../models/note-import-modal';
import { createTestNotebook, waitForZeppelinReady } from '../../utils';

// Hold focus() calls that ng-zorro makes on the modal host or its close button, then run the
// latest one in a microtask right after an input inside the modal gains focus — i.e. between
// fill()'s focus/select and its insertText.
const holdModalFocus = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __race: string[] };
    w.__race = [];
    const original = HTMLElement.prototype.focus;
    let released = false;
    let pending: (() => void) | null = null;
    HTMLElement.prototype.focus = function (this: HTMLElement, ...args: [FocusOptions?]) {
      const isModalTarget = this.tagName === 'NZ-MODAL-CONTAINER' || this.classList.contains('ant-modal-close');
      if (!released && isModalTarget) {
        w.__race.push(`held:${this.tagName.toLowerCase()}`);
        pending = () => original.apply(this, args);
        return;
      }
      return original.apply(this, args);
    };
    document.addEventListener(
      'focusin',
      event => {
        const target = event.target as HTMLElement;
        if (!released && pending && target.tagName === 'INPUT' && target.closest('nz-modal-container')) {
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
  });

const raceLog = (page: Page) => page.evaluate(() => (window as unknown as { __race: string[] }).__race);

// The create-note input has `autofocus`, so it can already hold focus when fill() starts and fill()
// then fires no focusin. ng-zorro moves focus to the host one frame after opening anyway, so start
// from a blurred input to let the held host focus land inside fill().
const blurInput = (input: Locator) => input.evaluate((el: HTMLElement) => el.blur());

const expectRawFillLost = async (page: Page, input: Locator) => {
  await blurInput(input);
  await input.fill('race-value');
  await page.waitForTimeout(500);
  expect(await raceLog(page)).toContain('released-mid-fill');
  await expect(input).not.toHaveValue('race-value');
};

const expectPageObjectFillKept = async (page: Page, input: Locator, fill: () => Promise<void>) => {
  await blurInput(input);
  await fill();
  await page.waitForTimeout(500);
  expect(await raceLog(page)).toContain('released-mid-fill');
  await expect(input).toHaveValue('race-value');
};

test.describe('ZZ modal focus race', () => {
  test.beforeEach(async ({ page }) => {
    await holdModalFocus(page);
    await page.goto('/#/');
    await waitForZeppelinReady(page);
  });

  test('create note: raw fill loses the text', async ({ page }) => {
    const home = new HomePage(page);
    await home.clickCreateNewNote();
    await expectRawFillLost(page, home.notebookNameInput);
  });

  test('create note: fillAndVerifyInput keeps the text', async ({ page }) => {
    const home = new HomePage(page);
    await home.clickCreateNewNote();
    await expectPageObjectFillKept(page, home.notebookNameInput, () =>
      home.fillAndVerifyInput(home.notebookNameInput, 'race-value')
    );
  });

  test('import note: raw fill loses the text', async ({ page }) => {
    const home = new HomePage(page);
    const modal = new NoteImportModal(page);
    await home.clickImportNote();
    await modal.importAsInput.waitFor({ state: 'visible' });
    await expectRawFillLost(page, modal.importAsInput);
  });

  test('import note: setImportAsName keeps the text', async ({ page }) => {
    const home = new HomePage(page);
    const modal = new NoteImportModal(page);
    await home.clickImportNote();
    await modal.importAsInput.waitFor({ state: 'visible' });
    await expectPageObjectFillKept(page, modal.importAsInput, () => modal.setImportAsName('race-value'));
  });

  for (const mode of ['raw', 'page-object'] as const) {
    test(`folder rename: ${mode} fill`, async ({ page }) => {
      const folder = `RaceFolder_${Date.now()}_${mode}`;
      await createTestNotebook(page, folder);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForZeppelinReady(page);
      const rename = new FolderRenamePage(page);
      await rename.clickRenameMenuItem(folder);
      await rename.renameInput.waitFor({ state: 'visible' });
      if (mode === 'raw') {
        await expectRawFillLost(page, rename.renameInput);
      } else {
        await expectPageObjectFillKept(page, rename.renameInput, () => rename.enterNewName('race-value'));
      }
    });
  }
});
