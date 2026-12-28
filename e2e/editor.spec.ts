import { expect, test } from '@playwright/test';

/**
 * Phase 01 acceptance flows (browser build), mapped to the acceptance list:
 * 1. launch editor → 2. create project → 3. create scene →
 * 4. add entity → 5. select + move entity → 6. edit via Inspector →
 * 7. Play → 8. real Phaser canvas → 9. Pause → 10. Stop →
 * 11. reload editor → 12. project restored from autosave.
 *
 * Prerequisites: `pnpm exec playwright install chromium` (or set
 * PW_EXECUTABLE_PATH to a Chromium binary). Run: `pnpm test:e2e`.
 */
test('full flow: create, scene, entity, drag, inspector, play/pause/stop', async ({ page }) => {
  await page.goto('/');

  // 1-2. Project Manager → New Project.
  await expect(page.getByRole('heading', { name: 'AM.ADVENTURE' })).toBeVisible();
  await page.getByRole('button', { name: 'New Project…' }).click();
  await page.getByLabel('Project name').fill('E2E Adventure');
  await page.getByRole('button', { name: 'Create Project' }).click();

  // Workspace: explorer + viewport + inspector + console.
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(page.getByLabel(/Scene .* editor canvas/)).toBeVisible();
  await expect(page.getByLabel('Inspector')).toBeVisible();
  await expect(page.getByLabel('Console')).toBeVisible();

  // 3. Add a scene.
  await page.getByRole('button', { name: 'Add scene' }).first().click();
  await expect(
    page.getByLabel('Project explorer').getByText('Scene 2', { exact: true }),
  ).toBeVisible();

  // 4. Add an entity — it becomes selected and the Inspector shows it.
  await page.getByRole('button', { name: 'Add rectangle entity' }).click();
  const entitySection = page.locator('section[aria-label="Selected entity"]');
  await expect(entitySection).toBeVisible();

  // 6. Rename the entity through the Inspector.
  await entitySection.locator('input[type="text"]').first().fill('Scout');
  await expect(page.getByLabel('Project explorer').getByText('Scout')).toBeVisible();

  // 5. Drag the selected entity inside the viewport editor canvas.
  const selected = page.locator('.scene-entity--selected');
  const titleBefore = await selected.getAttribute('title');
  const box = await selected.boundingBox();
  expect(box).not.toBeNull();
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 70, cy + 40, { steps: 10 });
  await page.mouse.up();
  const titleAfter = await selected.getAttribute('title');
  expect(titleAfter).not.toBe(titleBefore);
  expect(titleAfter).toContain('Scout');

  // 7-8. Play mounts a real Phaser canvas.
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('.viewport__phaser-host canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.runtime-badge').first()).toHaveText('PLAYING');

  // 9. Pause freezes the runtime (canvas stays mounted).
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.locator('.runtime-badge').first()).toHaveText('PAUSED');
  await expect(page.locator('.viewport__phaser-host canvas')).toBeVisible();

  // 10. Stop unloads Phaser and returns to the editor preview.
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByLabel(/Scene .* editor canvas/)).toBeVisible();
  await expect(page.locator('.runtime-badge').first()).toHaveText('STOPPED');
});

test('project survives a reload via autosave (steps 11-12)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New Project…' }).click();
  await page.getByLabel('Project name').fill('Persistent Adventure');
  await page.getByRole('button', { name: 'Create Project' }).click();
  await expect(page.getByLabel('Project explorer')).toBeVisible();

  await page.getByRole('button', { name: 'Add scene' }).first().click();
  await expect(
    page.getByLabel('Project explorer').getByText('Scene 2', { exact: true }),
  ).toBeVisible();

  // Autosave indicator appears after mutations.
  await expect(page.getByText(/Autosaved/)).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(
    page.getByLabel('Project explorer').getByText('Persistent Adventure', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel('Project explorer').getByText('Scene 2', { exact: true }),
  ).toBeVisible();
});

test('no horizontal overflow at desktop window sizes', async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 1024, height: 640 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    // Each iteration must start from the Project Manager, not from a
    // project restored by autosave: clear storage and reload.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByRole('button', { name: 'New Project…' }).click();
    await page.getByLabel('Project name').fill('Layout Check');
    await page.getByRole('button', { name: 'Create Project' }).click();
    await expect(page.getByLabel('Project explorer')).toBeVisible();

    const overflow = await page.evaluate(() => {
      const el = document.documentElement;
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
      };
    });
    expect(overflow.scrollWidth, `horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(
      overflow.clientWidth + 1,
    );
    expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  }
});
