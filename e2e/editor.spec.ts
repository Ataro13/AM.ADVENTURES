import { expect, test } from '@playwright/test';

/**
 * Phase 01 acceptance flows (browser build):
 * 1. Create a project from the Project Manager.
 * 2. Add a scene in the Scene Editor.
 * 3. Press Play — a real Phaser canvas must appear — then Pause/Stop.
 * 4. Reload the page — the project must be restored from storage.
 *
 * Run with: pnpm exec playwright install chromium && pnpm test:e2e
 */
test('create project, add scene, play with Phaser, stop', async ({ page }) => {
  await page.goto('/');

  // Project Manager (fresh browser profile => nothing restored yet).
  await expect(page.getByRole('heading', { name: 'AM.ADVENTURE' })).toBeVisible();
  await page.getByRole('button', { name: 'New Project…' }).click();

  await page.getByLabel('Project name').fill('E2E Adventure');
  await page.getByRole('button', { name: 'Create Project' }).click();

  // Workspace: explorer + viewport + inspector + console.
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(page.getByLabel(/Scene .* editor canvas/)).toBeVisible();
  await expect(page.getByLabel('Inspector')).toBeVisible();
  await expect(page.getByLabel('Console')).toBeVisible();

  // Add a scene.
  await page.getByRole('button', { name: '+ Scene' }).first().click();
  await expect(page.getByText('Scene 2')).toBeVisible();

  // Play must mount a real Phaser canvas.
  await page.getByRole('button', { name: /Play/ }).first().click();
  await expect(page.locator('.viewport__phaser-host canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.runtime-badge').first()).toHaveText('PLAYING');

  // Pause freezes the runtime (canvas stays, badge changes).
  await page.getByRole('button', { name: /Pause/ }).first().click();
  await expect(page.locator('.runtime-badge').first()).toHaveText('PAUSED');

  // Stop unloads Phaser and returns to the editor preview.
  await page.getByRole('button', { name: /Stop/ }).first().click();
  await expect(page.getByLabel(/Scene .* editor canvas/)).toBeVisible();
});

test('project survives a page reload (persistence acceptance)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New Project…' }).click();
  await page.getByLabel('Project name').fill('Persistent Adventure');
  await page.getByRole('button', { name: 'Create Project' }).click();
  await expect(page.getByLabel('Project explorer')).toBeVisible();

  await page.getByRole('button', { name: '+ Scene' }).first().click();
  await expect(page.getByText('Scene 2')).toBeVisible();

  // Explicit save (autosave + project.json download) must not error the UI.
  await page.keyboard.press('Control+s');
  await expect(page.getByText(/Autosaved/)).toBeVisible();

  // Reload: the autosaved project must be restored without user action.
  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(page.getByText('Scene 2')).toBeVisible();
});
