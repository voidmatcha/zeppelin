// TEMP probe: where does focus sit after ng-zorro modals finish opening, and where does a user's
// immediate typing go? Not for merge.
import { expect, Page, test } from '@playwright/test';
import { FolderRenamePage } from '../../models/folder-rename-page';
import { HomePage } from '../../models/home-page';
import { NoteImportModal } from '../../models/note-import-modal';
import { createTestNotebook, waitForZeppelinReady } from '../../utils';

const describeActive = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) {
      return 'none';
    }
    const attrs = ['placeholder', 'aria-label', 'name', 'role']
      .map(a => (el.getAttribute(a) ? `${a}=${el.getAttribute(a)}` : ''))
      .filter(Boolean)
      .join(' ');
    return `${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').slice(0, 2).join('.')} ${attrs}`;
  });

const probe = async (page: Page, label: string, input: ReturnType<Page['locator']>) => {
  const samples: string[] = [];
  for (const ms of [0, 100, 400, 1000]) {
    if (ms) {
      await page.waitForTimeout(ms === 100 ? 100 : ms === 400 ? 300 : 600);
    }
    samples.push(`${ms}ms: ${await describeActive(page)}`);
  }
  // A user who starts typing after the dialog has settled.
  await page.keyboard.type('typed');
  const value = await input.inputValue();
  console.log(`[probe] ${label} | ${samples.join(' | ')} | typed-after-1s -> input value "${value}"`);
  test.info().annotations.push({ type: 'probe', description: `${label}: ${samples.join(' | ')} | value="${value}"` });
  expect(samples.length).toBe(4);
};

test.describe('ZZ focus probe', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/');
    await waitForZeppelinReady(page);
  });

  test('create note', async ({ page }) => {
    const home = new HomePage(page);
    await home.nodeList.createNewNoteLink.click();
    await probe(page, 'create note', home.notebookNameInput);
  });

  test('import note', async ({ page }) => {
    const home = new HomePage(page);
    const modal = new NoteImportModal(page);
    await home.nodeList.importNoteLink.click();
    await probe(page, 'import note', modal.importAsInput);
  });

  test('folder rename', async ({ page }) => {
    const folder = `ProbeFolder_${Date.now()}`;
    await createTestNotebook(page, folder);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForZeppelinReady(page);
    const rename = new FolderRenamePage(page);
    const nameLink = page.getByTestId(`folder-${folder}`);
    await expect(nameLink).toBeVisible({ timeout: 60000 });
    await rename.clickRenameMenuItem(folder);
    await probe(page, 'folder rename', rename.renameInput);
  });
});
