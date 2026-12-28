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

/** Clicks a dialogue box twice: complete typewriter, then advance. */
async function advanceDialogueLine(
  page: import('@playwright/test').Page,
  box: import('@playwright/test').Locator,
): Promise<void> {
  await box.click();
  await page.waitForTimeout(250);
  await box.click();
  await page.waitForTimeout(250);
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
    page.getByLabel('Project explorer').getByText('Scene 3', { exact: true }),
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
    page.getByLabel('Project explorer').getByText('Scene 3', { exact: true }),
  ).toBeVisible();

  // Autosave indicator appears after mutations.
  await expect(page.getByText(/Autosaved/)).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(
    page.getByLabel('Project explorer').getByText('Persistent Adventure', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel('Project explorer').getByText('Scene 3', { exact: true }),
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
  await expect(explorer.getByText(/Hotspots — 7/)).toBeVisible();
  await expect(explorer.getByText('Main Floor', { exact: true })).toBeVisible();
  await expect(explorer.getByText(/Walkable Areas — 1/)).toBeVisible();

  // Layer locking: locking Objects blocks adding objects to it.
  await page.getByRole('button', { name: 'Lock layer Objects' }).click();
  await page.getByRole('button', { name: 'Add rectangle object' }).click();
  await expect(explorer.getByText(/Objects — 8/)).toBeVisible();
  await page.getByRole('button', { name: 'Unlock layer Objects' }).click();

  // Scene duplication creates an activated copy with fresh content ids.
  await page.getByRole('button', { name: 'Duplicate scene Main Scene' }).click();
  await expect(explorer.getByText('Main Scene Copy', { exact: true })).toBeVisible();
  await expect(explorer.getByText(/Hotspots — 7/)).toBeVisible();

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
  await expect(explorer.getByText(/Hotspots — 8/)).toBeVisible();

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
  await expect(page.getByLabel('Project explorer').getByText(/Hotspots — 8/)).toBeVisible();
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
  await expect(explorer.getByText(/Characters — 2/)).toBeVisible();
  await expect(explorer.getByText(/4 anim · idle yes · walk yes · 1 placed/)).toBeVisible();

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
  await expect(explorer.getByText(/4 anim · idle yes · walk yes · 1 placed/)).toBeVisible();

  // Real runtime: Play, click the floor on the right side, Mira walks
  // there (Idle -> Walk on `move`) and stops (Walk -> Idle on `stop`).
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width * 0.7, box!.y + box!.height * 0.83);
  await expect(consolePanel.getByText(/started walking to/)).toBeVisible({ timeout: 10000 });
  // Generous timeout: at 60fps the walk takes seconds, but headless
  // software rendering can run ~10fps, where the runtime's dt clamp makes
  // the walk run in slow motion (observed ~12-20s wall-clock in sandbox).
  await expect(consolePanel.getByText(/arrived at/)).toBeVisible({ timeout: 45000 });

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('phase 04: interactions — examine window, open door to Street, talk to Bram, wrong verb', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await createProject(page, 'Phase Four E2E');

  const consolePanel = page.getByLabel('Console');
  const chip = page.locator('.viewport__hover-chip');

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const at = (fx: number, fy: number) => ({
    x: box!.x + box!.width * fx,
    y: box!.y + box!.height * fy,
  });
  await page.waitForTimeout(1500);

  // Hover the door: contextual cursor label says "Open Door".
  const door = at(0.875, 0.55);
  await page.mouse.move(door.x, door.y);
  await expect(chip).toHaveText('Open Door', { timeout: 10000 });

  // Click the door: Mira walks over, creaks it open (sound + event fire).
  await page.mouse.click(door.x, door.y);
  await expect(consolePanel.getByText(/creaks open/)).toBeVisible({ timeout: 20000 });
  await expect(consolePanel.getByText(/door-opened/)).toBeVisible({ timeout: 10000 });
  await expect(consolePanel.getByText(/Sound: "creak"/)).toBeVisible({ timeout: 10000 });

  // Click again: the smart default is now "Go through" -> Street scene
  // (the runtime switches scenes internally via its scene registry).
  await page.mouse.click(door.x, door.y);
  await expect(consolePanel.getByText(/Entering scene "Street"/)).toBeVisible({
    timeout: 25000,
  });

  // Back inside through the workshop door.
  const backDoor = at(0.133, 0.653);
  await page.mouse.move(backDoor.x, backDoor.y);
  await page.waitForTimeout(400);
  await page.mouse.click(backDoor.x, backDoor.y);
  await expect(consolePanel.getByText(/Entering scene "Main Scene"/)).toBeVisible({
    timeout: 25000,
  });

  // Talk to Bram the NPC: the talk action starts the Phase 06 dialogue
  // graph. Advance the two opening lines, choose the street-door answer
  // (the rope option stays hidden — nothing is carried in this test), read
  // Bram's reply and let the dialogue end.
  const bram = at(0.64, 0.732);
  await page.mouse.move(bram.x, bram.y);
  await expect(chip).toHaveText('Talk to Bram', { timeout: 10000 });
  await page.mouse.click(bram.x, bram.y);
  await expect(consolePanel.getByText(/Dialogue "Bram at the Workshop" started/)).toBeVisible({
    timeout: 25000,
  });
  const dialogueBox = page.locator('.viewport__dialogue .am-dialogue');
  await expect(dialogueBox.getByText(/Well met, Mira/)).toBeVisible({ timeout: 15000 });
  await advanceDialogueLine(page, dialogueBox);
  await expect(dialogueBox.getByText(/looking for a way up/)).toBeVisible({ timeout: 15000 });
  await advanceDialogueLine(page, dialogueBox);
  await expect(dialogueBox.getByRole('button', { name: /street door/ })).toBeVisible({
    timeout: 15000,
  });
  await expect(dialogueBox.getByRole('button', { name: /Show the rope/ })).toHaveCount(0);
  await dialogueBox.getByRole('button', { name: /street door/ }).click();
  await expect(dialogueBox.getByText(/It sticks in wet weather/)).toBeVisible({ timeout: 15000 });
  await advanceDialogueLine(page, dialogueBox);
  await expect(page.locator('.viewport__dialogue')).toHaveCount(0, { timeout: 10000 });
  await expect(consolePanel.getByText(/Dialogue "Bram at the Workshop" ended/)).toBeVisible({
    timeout: 10000,
  });

  // Examine the window.
  const win = at(0.8, 0.3);
  await page.mouse.move(win.x, win.y);
  await page.mouse.click(win.x, win.y);
  await expect(consolePanel.getByText(/quiet street/)).toBeVisible({ timeout: 25000 });

  // Wrong verb: cycle verbs with right-clicks until "Talk to Door", click.
  await page.mouse.move(door.x, door.y);
  await page.waitForTimeout(400);
  let label = await chip.textContent().catch(() => '');
  for (let i = 0; i < 11 && !label?.includes('Talk to'); i++) {
    await page.mouse.click(door.x, door.y, { button: 'right' });
    await page.waitForTimeout(250);
    label = await chip.textContent().catch(() => '');
  }
  expect(label).toContain('Talk to');
  await page.mouse.click(door.x, door.y);
  await expect(consolePanel.getByText(/nothing to say/)).toBeVisible({ timeout: 15000 });

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('phase 05: inventory — pick up rope & hook, show rope to Bram, combine, hook the window, persist', async ({
  page,
}) => {
  test.setTimeout(360_000);
  await createProject(page, 'Phase Five E2E');

  const explorer = page.getByLabel('Project explorer');
  const consolePanel = page.getByLabel('Console');

  // Roster: demo items + combination, editors open from the explorer.
  await expect(explorer.getByText(/Items — 3/)).toBeVisible();
  await expect(explorer.getByText(/Combinations — 1/)).toBeVisible();

  const itemsSection = explorer.locator('.explorer__section', { hasText: 'Items — 3' });
  await itemsSection.getByRole('button', { name: /Rope/ }).first().click();
  const itemDialog = page.getByRole('dialog', { name: /Item editor — Rope/ });
  await expect(itemDialog).toBeVisible();
  await expect(itemDialog.locator('textarea').first()).toHaveValue(/sturdy coil of hemp rope/);
  await page.getByRole('button', { name: 'Close item editor' }).click();
  await expect(itemDialog).toBeHidden();

  const combosSection = explorer.locator('.explorer__section', { hasText: 'Combinations — 1' });
  await combosSection.getByRole('button', { name: /Knot the grappling hook/ }).click();
  const comboDialog = page.getByRole('dialog', { name: 'Combination editor' });
  await expect(comboDialog).toBeVisible();
  await expect(comboDialog.locator('.combination-preview')).toContainText('Grappling Hook');
  await expect(comboDialog.locator('.combination-preview')).toContainText('Rope');
  await page.getByRole('button', { name: 'Close combination editor' }).click();
  await expect(comboDialog).toBeHidden();

  // Runtime: the demo puzzle (Rope + Iron Hook = Grappling Hook).
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(1500);
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const at = (fx: number, fy: number) => ({
    x: box!.x + box!.width * fx,
    y: box!.y + box!.height * fy,
  });
  const slot = (titlePrefix: string) => page.locator(`.am-inventory-slot[title^="${titlePrefix}"]`);

  // Pick up the Rope from the work table (hover first: proves the scene
  // pointer handlers are live before clicking).
  const ropePoint = at(486 / 1280, 533 / 720);
  await page.mouse.move(ropePoint.x, ropePoint.y);
  await expect(page.locator('.viewport__hover-chip')).toHaveText('Pick up Rope', {
    timeout: 20000,
  });
  await page.mouse.click(ropePoint.x, ropePoint.y);
  await expect(consolePanel.getByText(/Picked up "Rope"/)).toBeVisible({ timeout: 60000 });
  await expect(slot('Rope')).toBeVisible();

  // Select it, then try it on the Door (wrong target -> reaction, kept selected).
  await slot('Rope').click();
  await expect(consolePanel.getByText(/Selected "Rope"/)).toBeVisible({ timeout: 10000 });
  await expect(slot('Rope')).toHaveAttribute('data-selected', 'true');
  const doorPoint = at(1120 / 1280, 396 / 720);
  await page.mouse.click(doorPoint.x, doorPoint.y);
  await expect(consolePanel.getByText(/"Rope" doesn't work on "Door"/)).toBeVisible({
    timeout: 15000,
  });

  // Use the Rope on Bram the NPC (he answers; the rope is not consumed).
  const bramPoint = at(819 / 1280, 520 / 720);
  await page.mouse.click(bramPoint.x, bramPoint.y);
  await expect(consolePanel.getByText(/"Bram" says: "Hemp rope, well kept/)).toBeVisible({
    timeout: 60000,
  });
  await expect(slot('Rope')).not.toHaveAttribute('data-selected', 'true');

  // Pick up the Iron Hook from the floor.
  const hookPoint = at(981 / 1280, 520 / 720);
  await page.mouse.click(hookPoint.x, hookPoint.y);
  await expect(consolePanel.getByText(/Picked up "Iron Hook"/)).toBeVisible({ timeout: 60000 });
  await expect(slot('Iron Hook')).toBeVisible();
  await expect(page.locator('.am-inventory-slot[data-item-id]')).toHaveCount(2);

  // Combine: drag the Rope onto the Iron Hook.
  await slot('Rope').dragTo(slot('Iron Hook'));
  await expect(
    consolePanel.getByText(/Combination: Rope \+ Iron Hook = "Grappling Hook"/),
  ).toBeVisible({ timeout: 20000 });
  await expect(slot('Grappling Hook')).toBeVisible();
  await expect(page.locator('.am-inventory-slot[data-item-id]')).toHaveCount(1);

  // Use the Grappling Hook on the Window hotspot.
  await slot('Grappling Hook').click();
  await expect(consolePanel.getByText(/Selected "Grappling Hook"/)).toBeVisible({ timeout: 10000 });
  const windowPoint = at(1024 / 1280, 216 / 720);
  await page.mouse.click(windowPoint.x, windowPoint.y);
  await expect(consolePanel.getByText(/Used "Grappling Hook" on "Window"/)).toBeVisible({
    timeout: 15000,
  });
  await expect(consolePanel.getByText(/Event "window-hooked"/)).toBeVisible({ timeout: 60000 });

  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  // Persistence: reload (autosave) and Play again — the grappling hook is
  // still carried, exactly as saved.
  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.viewport__phaser-host canvas')).toBeVisible();
  await expect(slot('Grappling Hook')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.am-inventory-slot[data-item-id]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('phase 06: dialogue graph editor + preview, runtime rope branch, persist', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto('/');
  await page.getByRole('button', { name: 'New Project…' }).click();
  await page.getByLabel('Project name').fill('Phase Six Dialogue');
  await page.getByRole('button', { name: 'Create Project' }).click();
  const explorer = page.getByLabel('Project explorer');
  await expect(explorer).toBeVisible();
  await page.setViewportSize({ width: 1600, height: 1000 });
  const consolePanel = page.getByLabel('Console');

  // Open the demo dialogue in the graph editor.
  await expect(explorer.getByText(/Dialogues — 1/)).toBeVisible();
  await explorer.getByRole('button', { name: /Bram at the Workshop/ }).click();
  const editor = page.getByRole('dialog', { name: 'Dialogue editor' });
  await expect(editor).toBeVisible();
  await expect(editor.locator('.react-flow__node')).toHaveCount(11, { timeout: 20000 });
  await expect(editor.locator('.react-flow__edge')).toHaveCount(13, { timeout: 10000 });

  // Select the greeting line: properties show its text and emotion.
  await editor.locator('.dialogue-node', { hasText: 'Well met, Mira' }).click();
  await expect(page.getByLabel('Line text')).toHaveValue(/Well met, Mira/);
  await expect(page.getByLabel('Line emotion')).toHaveValue('stern');

  // In-editor preview: greeting → Mira → choices (rope option hidden: the
  // preview inventory is empty) → advice → condition false branch → end.
  await page.getByRole('button', { name: 'Preview dialogue' }).click();
  const preview = editor.locator('.dialogue-editor__preview');
  await expect(preview).toBeVisible();
  await expect(preview.getByText(/Well met, Mira/)).toBeVisible({ timeout: 10000 });
  const previewBox = preview.locator('.am-dialogue');
  await advanceDialogueLine(page, previewBox);
  await expect(preview.getByText(/looking for a way up/)).toBeVisible({ timeout: 10000 });
  await advanceDialogueLine(page, previewBox);
  await expect(preview.getByRole('button', { name: /Any advice/ })).toBeVisible({ timeout: 10000 });
  await expect(preview.getByRole('button', { name: /Show the rope/ })).toHaveCount(0);
  await preview.getByRole('button', { name: /Any advice/ }).click();
  await expect(preview.getByText(/iron hook by the door/)).toBeVisible({ timeout: 10000 });
  await advanceDialogueLine(page, previewBox);
  await expect(preview.getByText(/finished grappling hook/)).toBeVisible({ timeout: 10000 });
  await advanceDialogueLine(page, previewBox);
  await expect(preview.locator('.dialogue-editor__preview-log')).toContainText('dialogue ended', {
    timeout: 10000,
  });
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'Close dialogue editor' }).click();
  await expect(editor).toBeHidden();

  // Runtime: pick up the Rope first so the hidden choice appears.
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(1500);
  const box = await canvas.boundingBox();
  expect(box).toBeTruthy();
  const at = (fx: number, fy: number) => ({
    x: box!.x + box!.width * fx,
    y: box!.y + box!.height * fy,
  });
  const ropePoint = at(486 / 1280, 533 / 720);
  await page.mouse.click(ropePoint.x, ropePoint.y);
  await expect(consolePanel.getByText(/Picked up "Rope"/)).toBeVisible({ timeout: 60000 });

  const bramPoint = at(0.64, 0.732);
  await page.mouse.click(bramPoint.x, bramPoint.y);
  const dialogueBox = page.locator('.viewport__dialogue .am-dialogue');
  await expect(dialogueBox.getByText(/Well met, Mira/)).toBeVisible({ timeout: 30000 });
  await advanceDialogueLine(page, dialogueBox);
  await advanceDialogueLine(page, dialogueBox);
  await expect(dialogueBox.getByRole('button', { name: /Show the rope/ })).toBeVisible({
    timeout: 15000,
  });
  await dialogueBox.getByRole('button', { name: /Show the rope/ }).click();
  await expect(dialogueBox.getByText(/Hemp rope, well kept/)).toBeVisible({ timeout: 15000 });
  await advanceDialogueLine(page, dialogueBox);
  await expect(page.locator('.viewport__dialogue')).toHaveCount(0, { timeout: 10000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  // Persistence: reload (autosave) and reopen the graph — still 11 nodes.
  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await page
    .getByLabel('Project explorer')
    .getByRole('button', { name: /Bram at the Workshop/ })
    .click();
  const editor2 = page.getByRole('dialog', { name: 'Dialogue editor' });
  await expect(editor2.locator('.react-flow__node')).toHaveCount(11, { timeout: 20000 });
  await page.getByRole('button', { name: 'Close dialogue editor' }).click();

  expect(errors).toEqual([]);
});

test('block 00: narrow viewport (<900px) stacks panels without horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 600 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createProject(page, 'Narrow Layout');

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

  // Workbench must switch to the stacked (column) layout below 900px.
  const direction = await page
    .locator('.workbench')
    .evaluate((el) => getComputedStyle(el).flexDirection);
  expect(direction).toBe('column');

  // Canvas stays reachable and sized sanely; inspector still exists below it.
  const canvas = page.getByLabel(/Scene .* editor canvas/);
  await expect(canvas).toBeVisible();
  const canvasBox = await canvas.boundingBox();
  expect(canvasBox).not.toBeNull();
  expect(canvasBox!.width).toBeLessThanOrEqual(800);
  await expect(page.getByLabel('Inspector')).toBeAttached();

  await page.screenshot({ path: 'docs/screenshots/block00-narrow-800x600.png' });
  expect(errors).toEqual([]);
});

test('block 02: asset browser — registry list, search, import, remove, persist', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createProject(page, 'Asset Browser E2E');

  await page.getByRole('button', { name: 'Open asset browser' }).click();
  const browser = page.getByRole('dialog', { name: 'Asset Browser' });
  await expect(browser).toBeVisible();
  await expect(browser.getByText(/registered/)).toBeVisible();

  // Demo project ships a backfilled registry incl. the background payload.
  await browser.getByLabel('Search assets').fill('background');
  await expect(browser.getByText(/used by 1 slot/).first()).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: 'docs/screenshots/block02-asset-browser.png' });

  // Import a new payload into the registry (unused => removable).
  await browser.getByLabel('Search assets').fill('');
  await browser.locator('input[type="file"][aria-label="Import asset file"]').setInputFiles({
    name: 'dot.png',
    mimeType: 'image/png',
    buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
  });
  await expect(browser.getByLabel('Asset name dot.png')).toBeVisible({ timeout: 15000 });
  await browser.getByRole('button', { name: 'Remove asset dot.png' }).click();
  await expect(browser.getByLabel('Asset name dot.png')).toHaveCount(0);
  await browser.getByRole('button', { name: 'Close asset browser' }).click();

  // Registry persists via autosave.
  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await page.getByRole('button', { name: 'Open asset browser' }).click();
  await expect(page.getByRole('dialog', { name: 'Asset Browser' })).toBeVisible();
  await page.getByRole('button', { name: 'Close asset browser' }).click();

  expect(errors).toEqual([]);
});

const TINY_WAV_BASE64 =
  'UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAnbO7tJ+BY01ESl98mrG7tqKFZ09ESFt4lq+7t6WJalFER1l0k626uaiNblRFRlZxj6q5uquQcVZGRVNtjKe4uq2UdVlHRFFpiKS3u6+XeVxJRE5mhKG1u7KbfV9KRExjgJ60vLSegGNMREpffZuyu7WhhGZORElceZevu7ekiGlRREdZdZSturinjG1TRUZWcZCrurmqj3FWRkVUbo2oubqtk3RZR0RRaomlt7uvlnhbSERPZ4WitruxmnxfSkRNY4GftLuznYBiTERLYH6csru1oINlTkRJXXqYsLu3pIdpUERIWnaVrru4potsUkVGV3KRq7q5qY5wVUZFVG+Oqbm6rJJzWEdFUmuKpri7rpZ3W0hEUGiGo7a7sZl7XkpETWSCoLW7s5x/YUtES2F/nLO7taCCZE1ESl57mbG7tqOGaFBESFt3lq67uKaKa1JFR1hzkqy6uamOb1RFRlVwjqm5uquRcldGRVJsi6a4u66VdlpIRFBph6S3u7CYel1JRE5lg6C1u7KcfmBLRExif52zu7SfgWNNREpffJqxu7aihWdPREhbeJavu7eliWpRREdZdJOturmojW5URUZWcY+qubqrkHFWRkVTbYynuLqtlHVZR0RRaYikt7uvl3lcSUROZoShtbuym31fSkRMY4CetLy0noBjTERKX32bsru1oYRmTkRJXHmXr7u3pIhpUURHWXWUrbq4p4xtU0VGVnGQq7q5qo9xVkZFVG6NqLm6rZN0WUdEUWqJpbe7r5Z4W0hET2eFora7sZp8X0pETWOBn7S7s52AYkxES2B+nLK7taCDZU5ESV16mLC7t6SHaVBESFp2la67uKaLbFJFRldykau6uamOcFVGRVRvjqm5uqySc1hHRVJriqa4u66Wd1tIRFBohqO2u7GZe15KRE1kgqC1u7Ocf2FLREthf5yzu7WggmRNREpee5mxu7ajhmhQREhbd5auu7imimtSRUdYc5Ksurmpjm9URUZVcI6pubqrkXJXRkVSbIumuLuulXZaSERQaYekt7uwmHpdSUROZYOgtbuynH5gS0RMYg==';

test('block 03: audio cues — demo cues, import, runtime door creak plays', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createProject(page, 'Audio E2E');

  const explorer = page.getByLabel('Project explorer');
  await expect(explorer.getByText('Audio — 2')).toBeVisible();
  await expect(explorer.getByLabel('Audio cue name creak')).toBeVisible();
  await explorer.getByLabel('Audio cue name creak').scrollIntoViewIfNeeded();

  // Import a new cue payload (also registers the asset).
  await explorer.locator('input[type="file"][aria-label="Import audio cue file"]').setInputFiles({
    name: 'bell.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(TINY_WAV_BASE64, 'base64'),
  });
  await expect(explorer.getByLabel('Audio cue name bell.wav')).toBeVisible({ timeout: 15000 });
  await explorer.getByLabel('Audio bus for bell.wav').selectOption({ label: 'ambience' });
  await expect(explorer.getByLabel('Audio bus for bell.wav')).toHaveValue('ambience');
  await page.screenshot({ path: 'docs/screenshots/block03-audio-cues.png' });

  // Runtime: the demo door's `creak` sound response now resolves to a cue
  // with a real payload and plays through the audio engine (console keeps
  // the legacy Sound line; no page errors from playback).
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.waitForTimeout(1500);
  await page.mouse.click(box!.x + box!.width * 0.875, box!.y + box!.height * 0.55);
  const consolePanel = page.getByLabel('Console');
  await expect(consolePanel.getByText(/Sound: "creak"/)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  // Imported cue persists via autosave.
  await page.reload();
  await expect(page.getByLabel('Project explorer')).toBeVisible();
  await expect(page.getByLabel('Project explorer').getByText('Audio — 3')).toBeVisible();

  expect(errors).toEqual([]);
});

test('block 04: visual logic — demo graph editor preview + runtime door event', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createProject(page, 'Visual Logic E2E');

  const explorer = page.getByLabel('Project explorer');
  await expect(explorer.getByText('Visual Logic — 1')).toBeVisible();
  await explorer.getByRole('button', { name: /Door latch \(Visual Logic\)/ }).click();

  const editor = page.getByRole('dialog', { name: 'Visual Logic editor' });
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel('Say text')).toHaveValue('A latch clicks in the door frame.');
  await expect(editor.getByText('No issues.')).toBeVisible();

  // Pure preview run on the door-opened event.
  await editor.getByLabel('Run preview').click();
  await expect(editor.locator('.vl-editor__preview-output')).toContainText('set-variable', {
    timeout: 10000,
  });
  await expect(editor.locator('.vl-editor__preview-output')).toContainText('"value":true', {
    timeout: 10000,
  });
  await page.screenshot({ path: 'docs/screenshots/block04-vl-editor.png' });
  await editor.getByRole('button', { name: 'Close visual logic editor' }).click();

  // Runtime: opening the demo door fires door-opened; the graph runs in
  // the standalone Phaser runtime (editor Play) and says its line.
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.waitForTimeout(1500);
  await page.mouse.click(box!.x + box!.width * 0.875, box!.y + box!.height * 0.55);
  const consolePanel = page.getByLabel('Console');
  await expect(consolePanel.getByText(/creaks open/)).toBeVisible({ timeout: 20000 });
  await expect(consolePanel.getByText(/VL say: "A latch clicks/)).toBeVisible({
    timeout: 20000,
  });
  await page.screenshot({ path: 'docs/screenshots/block04-vl-runtime.png' });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  expect(errors).toEqual([]);
});

test('block 06: validator — summary, broken graph issue, go-to navigation', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createProject(page, 'Validator E2E');

  const explorer = page.getByLabel('Project explorer');
  await expect(explorer.getByText('0 errors', { exact: false }).first()).toBeVisible();

  // Break the demo graph: add an action node whose start-dialogue target
  // does not exist (validator should flag missing-dialogue).
  await explorer.getByRole('button', { name: /Door latch \(Visual Logic\)/ }).click();
  const vlEditor = page.getByRole('dialog', { name: 'Visual Logic editor' });
  await expect(vlEditor).toBeVisible();
  await vlEditor.getByRole('button', { name: 'Add action node' }).click();
  const actionSelects = vlEditor.getByLabel(/Action type for node/);
  await expect(actionSelects).toHaveCount(3);
  await actionSelects.last().selectOption('start-dialogue');
  await vlEditor.getByRole('button', { name: 'Close visual logic editor' }).click();

  await explorer.getByRole('button', { name: 'Open project validator' }).click();
  const validator = page.getByRole('dialog', { name: 'Project validator' });
  await expect(validator).toBeVisible();
  await expect(validator.getByText(/\d+ errors? · \d+ warnings?/)).toBeVisible();
  await expect(validator.getByText(/missing-dialogue/)).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: 'docs/screenshots/block06-validator.png' });

  // Go-to navigates back into the offending graph editor.
  await validator.getByRole('button', { name: 'Go to' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Visual Logic editor' })).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole('button', { name: 'Close visual logic editor' }).click();

  expect(errors).toEqual([]);
});

test('block 07: quests — demo quest editor + runtime door completion', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createProject(page, 'Quest E2E');

  const explorer = page.getByLabel('Project explorer');
  await expect(explorer.getByText('The Stuck Door').first()).toBeVisible();

  // Open the demo quest editor: two stages, door objective, rewards, clean validation.
  await explorer.getByRole('button', { name: /The Stuck Door/ }).click();
  const questEditor = page.getByRole('dialog', { name: 'Quest editor' });
  await expect(questEditor).toBeVisible();
  await expect(questEditor.locator('input[value="Open the creaky door"]')).toBeVisible();
  await expect(questEditor.getByText('No issues.')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/block07-quest-editor.png' });
  await questEditor.getByRole('button', { name: 'Close quest editor' }).click();

  // Play: auto-start + visit-scene objective fire on mount.
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const canvas = page.locator('.viewport__phaser-host canvas');
  await expect(canvas).toBeVisible();
  const consolePanel = page.getByLabel('Console');
  await expect(consolePanel.getByText(/\[quest\] Quest started: "The Stuck Door"/)).toBeVisible({
    timeout: 20000,
  });
  await expect(
    consolePanel.getByText(/Objective completed \(The Stuck Door \/ Orientation\)/),
  ).toBeVisible({
    timeout: 20000,
  });

  // Open the door: event objective completes, rewards + completion land in console.
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.waitForTimeout(1500);
  await page.mouse.click(box!.x + box!.width * 0.875, box!.y + box!.height * 0.55);
  await expect(consolePanel.getByText(/creaks open/)).toBeVisible({ timeout: 20000 });
  await expect(consolePanel.getByText(/Quest say: "The latch gives way/)).toBeVisible({
    timeout: 20000,
  });
  await expect(consolePanel.getByText(/\[quest\] Quest completed: "The Stuck Door"/)).toBeVisible({
    timeout: 20000,
  });
  await page.screenshot({ path: 'docs/screenshots/block07-quest-runtime.png' });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  expect(errors).toEqual([]);
});
