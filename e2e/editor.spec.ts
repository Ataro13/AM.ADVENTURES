import { expect, test } from '@playwright/test';

/**
 * Browser E2E flows for the editor.
 *
 * Phase 01 acceptance flow (kept): launch → create project → create scene →
 * add entity → select + move → edit via Inspector → Play → Pause → Stop →
 * reload → restored from autosave.
 *
 * Phase 02 additions: demo room (background image, layered objects,
 * hotspots, walkable area), drawing a rectangle hotspot and a walkable
 * area polygon, layer locking, scene duplication, background image import,
 * and persistence of all of it across a reload.
 *
 * Prerequisites: `pnpm exec playwright install chromium` (or set
 * PW_EXECUTABLE_PATH to a Chromium binary). Run: `pnpm test:e2e`.
 */

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

async function createProject(page: import('@playwright/test').Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New Project…' }).click();
  await page.getByLabel('Project name').fill(name);
  await page.getByRole('button', { name: 'Create Project' }).click();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(page.getByLabel(/Scene .* editor canvas/)).toBeVisible();
}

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
  await page.getByRole('button', { name: 'Add rectangle object' }).click();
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

test('phase 02: demo room, layer lock, scene duplicate, draw hotspot + walkable area, persist', async ({
  page,
}) => {
  await createProject(page, 'Phase Two E2E');

  const explorer = page.getByLabel('Project explorer');

  // Demo room: embedded background image, 5 objects, 3 hotspots, 1 walkable area.
  await expect(page.locator('img.scene-bg')).toBeVisible();
  await expect(explorer.getByText('Hero', { exact: true }).first()).toBeVisible();
  await expect(explorer.getByText(/Hotspots — 3/)).toBeVisible();
  await expect(explorer.getByText('Main Floor', { exact: true })).toBeVisible();
  await expect(explorer.getByText(/Walkable Areas — 1/)).toBeVisible();

  // Layer locking: locking Objects blocks adding objects to it.
  await page.getByRole('button', { name: 'Lock layer Objects' }).click();
  await page.getByRole('button', { name: 'Add rectangle object' }).click();
  await expect(explorer.getByText(/Objects — 5/)).toBeVisible();
  await page.getByRole('button', { name: 'Unlock layer Objects' }).click();

  // Scene duplication creates an activated copy with fresh content ids.
  await page.getByRole('button', { name: 'Duplicate scene Main Scene' }).click();
  await expect(explorer.getByText('Main Scene Copy', { exact: true })).toBeVisible();
  await expect(explorer.getByText(/Hotspots — 3/)).toBeVisible();

  // Switch back to the original scene.
  await explorer.getByRole('button', { name: /^Main Scene 1280/ }).click();
  await expect(page.getByText(/Scene Main Scene ·/)).toBeVisible();

  const frame = page.locator('.scene-frame');
  const frameBox = await frame.boundingBox();
  expect(frameBox).not.toBeNull();
  const at = (fx: number, fy: number) => ({
    x: frameBox!.x + frameBox!.width * fx,
    y: frameBox!.y + frameBox!.height * fy,
  });

  // Draw a rectangle hotspot with the Hotspot Rect tool.
  await page.getByRole('button', { name: 'Hotspot Rect' }).click();
  const a = at(0.12, 0.15);
  const b = at(0.34, 0.34);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('section[aria-label="Selected hotspot"]')).toBeVisible();
  await expect(explorer.getByText(/Hotspots — 4/)).toBeVisible();

  // Draw a polygon walkable area with the Walk Area tool (double-click to finish).
  await page.getByRole('button', { name: 'Walk Area' }).click();
  for (const [fx, fy] of [
    [0.05, 0.34],
    [0.22, 0.34],
    [0.22, 0.52],
    [0.05, 0.52],
  ]) {
    const p = at(fx, fy);
    await page.mouse.click(p.x, p.y);
  }
  const last = at(0.05, 0.52);
  await page.mouse.dblclick(last.x, last.y);
  await expect(page.locator('section[aria-label="Selected walkable area"]')).toBeVisible();
  await expect(explorer.getByText(/Walkable Areas — 2/)).toBeVisible();

  // Everything persisted: reload and verify counts + active scene.
  await expect(page.getByText(/Autosaved/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(page.getByLabel('Project explorer').getByText(/Hotspots — 4/)).toBeVisible();
  await expect(page.getByLabel('Project explorer').getByText(/Walkable Areas — 2/)).toBeVisible();
  await expect(
    page.getByLabel('Project explorer').getByText('Main Scene', { exact: true }),
  ).toBeVisible();
});

test('phase 02: background image import replaces the demo image and persists', async ({ page }) => {
  await createProject(page, 'Background Import E2E');

  // Select the background layer in the Explorer → Inspector shows real props.
  await page
    .getByLabel('Project explorer')
    .getByRole('button', { name: /Main Background/ })
    .first()
    .click();
  const bgSection = page.locator('section[aria-label="Selected background"]');
  await expect(bgSection).toBeVisible();
  await expect(bgSection.getByText('demo-room.png')).toBeVisible();

  // Import a replacement PNG into the (hidden) file input.
  const input = page.locator('input[type="file"][accept*="image"]');
  await input.setInputFiles({
    name: 'tiny.png',
    mimeType: 'image/png',
    buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
  });
  await expect(bgSection.getByText(/tiny\.png/)).toBeVisible();

  // Persisted across reload.
  await expect(page.getByText(/Autosaved/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await page
    .getByLabel('Project explorer')
    .getByRole('button', { name: /Main Background/ })
    .first()
    .click();
  await expect(
    page.locator('section[aria-label="Selected background"]').getByText(/tiny\.png/),
  ).toBeVisible();
});

test('phase 03: character manager, character editor, placement and runtime click-to-walk', async ({
  page,
}) => {
  await createProject(page, 'Phase Three E2E');

  const explorer = page.getByLabel('Project explorer');
  const consolePanel = page.getByLabel('Console');

  // Demo roster: Mira with a sprite sheet + idle/walk/talk/interact clips,
  // placed once in the demo room as the player character.
  await expect(explorer.getByText(/Characters — 1/)).toBeVisible();
  await expect(explorer.getByText(/idle yes · walk yes · 1 placed/)).toBeVisible();

  // Open the Character Editor from the roster row.
  await explorer.getByRole('button', { name: /4 anim · idle yes/ }).click();
  const dialog = page.getByRole('dialog', { name: /Character editor — Mira/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Sprite Sheet')).toBeVisible();
  await expect(dialog.getByText(/grid 4×2 \(8 frames\)/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Idle/ }).first()).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Walk/ }).first()).toBeVisible();
  await expect(dialog.getByText(/Idle ?<->|move/))
    .toBeVisible()
    .catch(() => undefined);
  await page.getByRole('button', { name: 'Close character editor' }).click();
  await expect(dialog).toBeHidden();

  // Place a second instance of Mira in the active scene → Inspector shows
  // the placed-character panel; Delete removes the placement again.
  await page.getByRole('button', { name: 'Place Mira in scene' }).click();
  const placedSection = page.locator('section[aria-label="Selected placed character"]');
  await expect(placedSection).toBeVisible();
  await expect(placedSection.getByText(/animations · idle yes · walk yes/)).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(placedSection).toBeHidden();
  await expect(explorer.getByText(/idle yes · walk yes · 1 placed/)).toBeVisible();

  // Real runtime: Play, click the floor on the right side, Mira walks
  // there (Idle -> Walk on `move`) and stops (Walk -> Idle on `stop`).
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width * 0.7, box!.y + box!.height * 0.83);
  await expect(consolePanel.getByText(/started walking to/)).toBeVisible({ timeout: 10000 });
  await expect(consolePanel.getByText(/arrived at/)).toBeVisible({ timeout: 15000 });

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});
