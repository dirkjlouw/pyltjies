import { expect, test } from '@playwright/test';
import { dart, place, seedUser, uniqueName } from './helpers.js';

test.use({ serviceWorkers: 'block' });

const nav = (page) => page.getByRole('navigation', { name: 'Main' });

async function twoPlayers(context, page) {
  const meName = uniqueName('Dirk');
  const themName = uniqueName('Sam');
  await seedUser(context, { name: meName });
  await seedUser(null, { name: themName });
  await page.goto('/');
  await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: themName }).click();
  return { meName, themName };
}

async function chooseRules(page, game, wanted) {
  await page.getByRole('group', { name: 'Game' }).getByRole('button', { name: game, exact: true }).click();
  for (const [label, on] of Object.entries(wanted)) await page.getByLabel(label).setChecked(on);
}

test('501: darts subtract, a typed total works, bust and undo behave', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  await chooseRules(page, '501', { 'Open on a double': false, 'Finish on a double': true });
  await page.getByRole('button', { name: 'Start game' }).click();

  const me = page.locator(`[data-player="${meName}"] .left`);
  const them = page.locator(`[data-player="${themName}"] .left`);
  await expect(me).toHaveText('501');

  await dart(page, '20', 'Treble');
  await expect(me).toHaveText('441');
  await dart(page, '20');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(me).toHaveText('441');
  await dart(page, '19', 'Treble');
  await dart(page, 'Miss');
  await expect(me).toHaveText('384');
  await expect(page.locator('.status')).toContainText(themName);

  await page.getByRole('button', { name: 'Three-dart total' }).click();
  await page.locator('#total-input').fill('179');
  await page.getByRole('button', { name: 'Score it' }).click();
  await expect(page.locator('.toast')).toContainText("can't make that");
  await page.locator('#total-input').fill('85');
  await page.getByRole('button', { name: 'Score it' }).click();
  await expect(them).toHaveText('416');
  await expect(page.locator('.status')).toContainText(meName);
});

test('a head start and double-out finish, saved to the ladder and banter, with banter added', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': true });
  await page.getByLabel(`${meName} head start`).fill('180');
  await page.getByLabel(`${meName} head start`).blur();
  await page.getByRole('button', { name: 'Start game' }).click();
  const me = page.locator(`[data-player="${meName}"] .left`);
  await expect(me).toHaveText('121');

  await dart(page, '20', 'Treble');
  await dart(page, '20');
  await dart(page, '1');
  await expect(me).toHaveText('40');
  await page.getByRole('button', { name: 'Three-dart total' }).click();
  await page.locator('#total-input').fill('60');
  await page.getByRole('button', { name: 'Score it' }).click();
  await page.getByRole('button', { name: 'Dart by dart' }).click();
  await dart(page, '20');
  await expect(page.locator('.toast')).toHaveCount(0);
  await expect(me).toHaveText('20');
  await dart(page, '10');
  await expect(me).toHaveText('10');
  await dart(page, '5', 'Double');
  await expect(page.getByRole('heading', { name: `${meName} wins` })).toBeVisible();

  await page.getByRole('button', { name: 'Undo last dart' }).click();
  await expect(me).toHaveText('10');
  await dart(page, '5', 'Double');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
  await expect(page.locator('#waiting')).toHaveCount(0);

  await page.getByRole('button', { name: 'See the banter' }).click();
  const card = page.locator('.match', { hasText: meName }).first();
  await expect(card).toContainText('301, straight in, double out');
  await card.getByLabel('Add banter').fill('Pure skill, <b>obviously</b>');
  await card.getByRole('button', { name: 'Say it' }).click();
  await expect(page.locator('.match', { hasText: meName }).first().locator('.comments')).toContainText('Pure skill, <b>obviously</b>');

  await nav(page).getByRole('button', { name: 'Ladder' }).click();
  const row = page.locator('#ladder tr', { hasText: meName });
  await expect(row).toContainText('(you)');
  await expect(row.locator('td').nth(2)).toHaveText('3');
  await expect(page.locator('#rivals')).toContainText(`${themName}: 1 won, 0 lost`);
  await expect(page.locator('#handicaps')).toContainText('not rated yet');
});

test('a bust is called out and puts the score back', async ({ page, context }) => {
  const { meName } = await twoPlayers(context, page);
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': false });
  await page.getByLabel(`${meName} head start`).fill('180');
  await page.getByLabel(`${meName} head start`).blur();
  await page.getByRole('button', { name: 'Start game' }).click();
  const me = page.locator(`[data-player="${meName}"] .left`);
  await page.getByRole('button', { name: 'Three-dart total' }).click();
  await page.locator('#total-input').fill('140');
  await page.getByRole('button', { name: 'Score it' }).click();
  await expect(me).toHaveText('121');
  await expect(page.locator('.toast')).toHaveText('Bust');
});

test('Killer: the board marks, opens, scores, closes and goes dead', async ({ page, context }) => {
  const { themName } = await twoPlayers(context, page);
  await chooseRules(page, 'Killer', { '1 to 9 count on D and T': true, 'Dead numbers count on D and T': true });
  await page.getByRole('button', { name: 'Start game' }).click();

  const row = (name) => page.locator(`.board tr[data-row="${name}"]`);
  const marks = (name, side) => row(name).locator(`td[data-side="${side}"]`);

  await dart(page, '20', 'Treble');
  await place(page, '20 row');
  await expect(marks(20, 0)).toHaveText('XXX');
  await dart(page, '20');
  await expect(page.locator('#score-0')).toHaveText('20');
  await dart(page, '5', 'Double');
  await expect(marks('D', 0)).toHaveText('X');
  await expect(page.locator('.status')).toContainText(themName);

  await dart(page, '20', 'Treble');
  await place(page, '20 row');
  await expect(marks(20, 1)).toHaveText('XXX');
  await expect(row(20)).toHaveClass(/dead/);
  await dart(page, 'Miss');
  await dart(page, 'Miss');

  await dart(page, '20');
  await expect(page.locator('.toast')).toContainText('dead');
  await expect(page.locator('#score-0')).toHaveText('20');
  await dart(page, '20', 'Treble');
  await expect(marks('T', 0)).toHaveText('X');
});

test('Killer: per-player rules, so his doubles count and mine place on a row', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  await page.getByRole('group', { name: 'Game' }).getByRole('button', { name: 'Killer', exact: true }).click();
  await page.getByLabel('Different rules per player').check();
  const mine = page.locator(`[data-rules-for="${meName}"]`);
  const theirs = page.locator(`[data-rules-for="${themName}"]`);
  await mine.getByLabel('1 to 9 count on D and T').uncheck();
  await page.locator(`[data-rules-for="${meName}"]`).getByLabel('Dead numbers count on D and T').uncheck();
  await expect(page.locator(`[data-rules-for="${themName}"]`).getByLabel('1 to 9 count on D and T')).toBeChecked();
  await expect(theirs).toBeVisible();
  await page.getByRole('button', { name: 'Start game' }).click();

  const marks = (name, side) => page.locator(`.board tr[data-row="${name}"] td[data-side="${side}"]`);

  // Mine: no 1 to 9 buttons.
  await page.getByRole('group', { name: 'Multiplier' }).getByRole('button', { name: 'Double', exact: true }).click();
  await expect(page.locator('.pad').getByRole('button', { name: '5', exact: true })).toHaveCount(0);
  await dart(page, '20', 'Treble');
  await place(page, 'T row');
  await expect(marks('T', 0)).toHaveText('X');
  await expect(marks(20, 0)).toHaveText('');
  await dart(page, '20', 'Treble');
  await place(page, '20 row');
  await expect(marks(20, 0)).toHaveText('XXX');
  await dart(page, 'Miss');

  // Theirs: a double 5 counts straight away, with no question.
  await dart(page, '5', 'Double');
  await expect(marks('D', 1)).toHaveText('X');

  await page.getByRole('button', { name: 'End now' }).click().catch(() => {});
});

test('Killer: the end-now button gives it to the higher score', async ({ page, context }) => {
  const { meName } = await twoPlayers(context, page);
  await chooseRules(page, 'Killer', { '1 to 9 count on D and T': true, 'Dead numbers count on D and T': true });
  await page.getByRole('button', { name: 'Start game' }).click();
  await dart(page, '20', 'Treble');
  await place(page, '20 row');
  await dart(page, '20');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'End now' }).click();
  await expect(page.getByRole('heading', { name: `${meName} wins` })).toBeVisible();
});

test('a game survives closing the app, and a result made offline is sent later', async ({ page, context }) => {
  const { meName } = await twoPlayers(context, page);
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': false });
  await page.getByLabel(`${meName} head start`).fill('180');
  await page.getByLabel(`${meName} head start`).blur();
  await page.getByRole('button', { name: 'Start game' }).click();
  await dart(page, '20', 'Treble');
  await page.reload();
  const me = page.locator(`[data-player="${meName}"] .left`);
  await expect(me).toHaveText('61');
  await dart(page, '20', 'Treble');
  await dart(page, '1');
  await expect(page.getByRole('heading', { name: `${meName} wins` })).toBeVisible();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.locator('#waiting')).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => {
    const league = await page.request.get('/api/league').then((res) => res.json());
    return league.ladder.find((player) => player.name === meName)?.wins;
  }).toBe(1);
});

test('sharing sends the banter and scores', async ({ page, context }) => {
  await page.addInitScript(() => {
    window.shared = [];
    navigator.canShare = () => false;
    navigator.share = async (data) => { window.shared.push(data); };
  });
  const { meName } = await twoPlayers(context, page);
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': false });
  await page.getByLabel(`${meName} head start`).fill('180');
  await page.getByLabel(`${meName} head start`).blur();
  await page.getByRole('button', { name: 'Start game' }).click();
  await dart(page, '20', 'Treble');
  await dart(page, '20', 'Treble');
  await dart(page, '1');
  await page.getByRole('button', { name: 'Save result' }).click();
  await page.getByRole('button', { name: 'Share result' }).click();
  await expect.poll(() => page.evaluate(() => window.shared.length)).toBe(1);
  const { text } = await page.evaluate(() => window.shared[0]);
  expect(text).toContain(`${meName} 0 left`);
  expect(text).toContain('Pyltjies, for tossers');
});

test('the game screen fits a phone with no sideways scrolling', async ({ page, context }) => {
  await twoPlayers(context, page);
  await chooseRules(page, 'Killer', { '1 to 9 count on D and T': true, 'Dead numbers count on D and T': true });
  await page.getByRole('button', { name: 'Start game' }).click();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});

test('the saloon look: DOS header and menu, snooker ball ranks, nothing unreadable', async ({ page, context }) => {
  const { meName } = await twoPlayers(context, page);
  await expect(page.locator('.prompt')).toHaveText('C:\\DARTS>');
  await expect(page.locator('#who')).toHaveText(meName);
  await expect(page.locator('h1')).toHaveCSS('color', 'rgb(255, 255, 85)');
  await expect(page.locator('.top')).toHaveCSS('background-color', 'rgb(0, 0, 170)');
  await nav(page).getByRole('button', { name: 'Ladder' }).click();
  const firstBall = page.locator('#ladder .ball').first();
  await expect(firstBall).toHaveText('1');
  await expect(firstBall).toHaveClass(/ball-1/);
  await expect(page.locator('#ladder .rank').first()).toHaveText('Sheriff');
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});

test('Killer: the choice shows what each option would do', async ({ page, context }) => {
  await twoPlayers(context, page);
  await chooseRules(page, 'Killer', { '1 to 9 count on D and T': false, 'Dead numbers count on D and T': false });
  await page.getByRole('button', { name: 'Start game' }).click();
  const choices = page.locator('.choices');

  await dart(page, '18', 'Treble');
  await expect(choices).toContainText('18 row: 3 marks');
  await expect(choices).toContainText('T row: 1 mark');
  await choices.getByRole('button', { name: 'Back' }).click();
  await expect(choices).toHaveCount(0);

  await dart(page, '18', 'Treble');
  await place(page, '18 row');
  await dart(page, '18', 'Treble');
  await expect(choices).toContainText('18 row: 54 points');
  await place(page, '18 row');
  await expect(page.locator('#score-0')).toHaveText('54');
});

for (const width of [340, 390, 560, 600, 800, 1400]) {
  test(`the header, menu and cards share the same edges at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 900 });
    await twoPlayers(context, page);
    const box = async (selector) => page.locator(selector).first().boundingBox();
    const frame = await box('.dos-frame');
    const card = await box('#screen .card');
    const tabs = await box('.nav button:first-child');
    const lastTab = await box('.nav button:last-child');
    expect(Math.abs(frame.x - card.x)).toBeLessThan(1);
    expect(Math.abs(frame.width - card.width)).toBeLessThan(1);
    expect(Math.abs(tabs.x - card.x)).toBeLessThan(1);
    expect(Math.abs(lastTab.x + lastTab.width - (card.x + card.width))).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('a guest can be added, invited and removed', async ({ page, context }) => {
  await page.addInitScript(() => {
    window.shared = [];
    navigator.share = async (data) => { window.shared.push(data); };
  });
  await twoPlayers(context, page);
  const name = uniqueName('Rudine');
  await page.getByLabel('Add a guest').fill(name);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Players' })).toContainText(`3. ${name} (guest)`);

  await page.getByRole('button', { name: `Invite ${name}` }).click();
  await expect.poll(() => page.evaluate(() => window.shared.length)).toBe(1);
  const invite = await page.evaluate(() => window.shared[0]);
  expect(invite.url).toContain('?invite=');
  expect(invite.text).toContain(name);
  await expect(page.getByRole('heading', { name: 'New game' })).toBeVisible();

  await page.getByRole('button', { name: `Remove ${name}` }).click();
  await expect(page.getByRole('group', { name: 'Players' })).not.toContainText(name);
  await expect(page.locator('#guests')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('group', { name: 'Players' })).not.toContainText(name);
});

test('three players take turns in 501', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  const third = uniqueName('Jo');
  await page.getByLabel('Add a guest').fill(third);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await chooseRules(page, '501', { 'Open on a double': false, 'Finish on a double': false });
  await page.getByRole('button', { name: 'Start game' }).click();
  for (const [name, next] of [[meName, themName], [themName, third], [third, meName]]) {
    await expect(page.locator('.status')).toContainText(`${name} to throw`);
    await page.getByRole('button', { name: 'Three-dart total' }).click();
    await page.locator('#total-input').fill('60');
    await page.getByRole('button', { name: 'Score it' }).click();
    await expect(page.locator(`[data-player="${name}"] .left`)).toHaveText('441');
    await expect(page.locator('.status')).toContainText(`${next} to throw`);
  }
});

test('Killer with four players: teams from throwing order, sharing the board', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  const three = uniqueName('Jo');
  const four = uniqueName('Ben');
  for (const guest of [three, four]) {
    await page.getByLabel('Add a guest').fill(guest);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await chooseRules(page, 'Killer', { '1 to 9 count on D and T': true, 'Dead numbers count on D and T': true });
  await expect(page.locator('#teams')).toContainText(`${meName} and ${three} against ${themName} and ${four}`);
  await page.getByRole('button', { name: 'Start game' }).click();

  const heads = page.locator('.board thead tr').first().locator('th');
  await expect(heads.first()).toHaveText(`${meName} and ${three}`);
  await expect(heads.last()).toHaveText(`${themName} and ${four}`);
  await expect(page.locator('.status')).toContainText(`${meName} to throw`);
  await dart(page, '20', 'Treble');
  await place(page, '20 row');
  await dart(page, 'Miss');
  await dart(page, 'Miss');
  await expect(page.locator('.status')).toContainText(`${themName} to throw`);
  await dart(page, 'Miss');
  await dart(page, 'Miss');
  await dart(page, 'Miss');
  await expect(page.locator('.status')).toContainText(`${three} to throw`);
  await dart(page, '20');
  await expect(page.locator('#score-0')).toHaveText('20');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'End now' }).click();
  await expect(page.getByRole('heading', { name: `${meName} and ${three} win` })).toBeVisible();
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
  await expect(page.locator('.score')).toContainText(`${meName} and ${three} 20`);
  await expect(page.locator('#waiting')).toHaveCount(0);
});

test('Killer 2 against 1 asks how often the player alone throws', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  const third = uniqueName('Jo');
  await page.getByLabel('Add a guest').fill(third);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await chooseRules(page, 'Killer', { '1 to 9 count on D and T': true, 'Dead numbers count on D and T': true });
  await expect(page.locator('#teams')).toContainText(`${meName} and ${third} against ${themName}`);

  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('#setup-error')).toContainText(`how often ${themName} throws`);

  await page.getByRole('group', { name: 'Turns for the player alone' }).getByRole('button', { name: /^Once a round/ }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  const throwers = [meName, themName, third, meName];
  for (const name of throwers) {
    await expect(page.locator('.status')).toContainText(`${name} to throw`);
    await dart(page, 'Miss');
    await dart(page, 'Miss');
    await dart(page, 'Miss');
  }
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'End now' }).click();
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.locator('#waiting')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible();
});

async function shortGame(page, meName) {
  await page.getByLabel(`${meName} head start`).fill('180');
  await page.getByLabel(`${meName} head start`).blur();
  await page.getByRole('button', { name: 'Start game' }).click();
}

async function typeTotal(page, total) {
  await page.locator('#total-input').fill(String(total));
  await page.getByRole('button', { name: 'Score it' }).click();
}

test('ways to finish show up and follow the darts, and a typed total can win on a double', async ({ page, context }) => {
  const { meName } = await twoPlayers(context, page);
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': true });
  await shortGame(page, meName);
  const me = page.locator(`[data-player="${meName}"]`);
  await expect(me).toContainText('180 head start');
  await page.getByRole('button', { name: 'Three-dart total' }).click();
  await typeTotal(page, 41);
  await expect(page.locator('#finishes')).toHaveCount(0); // 301 left can't be finished
  await typeTotal(page, 60);
  await expect(page.locator('.route')).toHaveText(['T20, D10', 'T16, D16', 'S20, S20, D20']);

  await page.getByRole('button', { name: 'Dart by dart' }).click();
  await dart(page, '16', 'Treble');
  await expect(page.locator('.route')).toHaveText(['D16']);
  await page.getByRole('button', { name: 'Undo' }).click();

  // Typing what's left asks about the double. Not on a double is a bust.
  await page.getByRole('button', { name: 'Three-dart total' }).click();
  await typeTotal(page, 80);
  await page.getByRole('button', { name: 'Not on a double, so bust' }).click();
  await expect(me.locator('.left')).toHaveText('80');
  await typeTotal(page, 60);

  // One tap, with nothing typed, wins it.
  const winning = page.getByRole('group', { name: 'Winning dart' });
  await expect(winning.getByRole('button')).toHaveText(['2nd dart', '3rd dart']);
  await winning.getByRole('button', { name: '3rd dart' }).click();
  await expect(page.getByRole('heading', { name: `${meName} wins` })).toBeVisible();
});

test('anyone can start, and the start moves on after a saved game', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': false });
  const first = page.getByRole('group', { name: 'First to throw' });
  await expect(first.getByRole('button', { name: meName })).toHaveAttribute('aria-pressed', 'true');
  await first.getByRole('button', { name: themName }).click();
  await expect(first.getByRole('button', { name: themName })).toHaveAttribute('aria-pressed', 'true');
  await shortGame(page, themName);
  await expect(page.locator('.status')).toContainText(`${themName} to throw`);
  await dart(page, '20', 'Treble');
  await dart(page, '20', 'Treble');
  await dart(page, '1');
  await page.getByRole('button', { name: 'Save result' }).click();
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('.status')).toContainText(`${meName} to throw`);
});

test('Killer with 3 players: changing who starts keeps the teams', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  const third = uniqueName('Jo');
  await page.getByLabel('Add a guest').fill(third);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('group', { name: 'Game' }).getByRole('button', { name: 'Killer', exact: true }).click();
  const first = page.getByRole('group', { name: 'First to throw' });
  await expect(first.getByRole('button')).toHaveCount(2);
  await first.getByRole('button', { name: third }).click();
  await expect(page.locator('#teams')).toContainText(`${third} and ${meName} against ${themName}`);
});

test('a suggested head start shows where it comes from, and can be switched off', async ({ page, context }) => {
  const me = await seedUser(context, { name: uniqueName('Dirk') });
  const them = await seedUser(null, { name: uniqueName('Sam') });
  await page.goto('/');
  const rules = { doubleIn: false, doubleOut: false };
  const total = (points, darts = 3) => ({ t: 'total', total: points, opened: true, onDouble: false, darts });
  for (let game = 0; game < 3; game++) {
    const response = await page.request.post('/api/matches', {
      data: {
        id: crypto.randomUUID(), playedAt: Date.now(),
        config: { game: 'x01', start: 301, sides: [me, them].map(({ id }) => ({ userId: id, head: 0, rules })) },
        events: [total(100), total(60), total(100), total(60), total(101)],
      },
    });
    expect(response.ok()).toBe(true);
  }
  await page.reload();
  await page.getByRole('group', { name: 'Players' }).getByRole('button', { name: them.name }).click();
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': false });
  // 301 in 9 darts is 100.3 and 120 in 6 is 60: a gap of 40.33 x 6.67 is 269, held to the 60% limit of 180.
  await expect(page.getByLabel(`${them.name} head start`)).toHaveValue('180');
  await expect(page.locator('.head-reason').first()).toContainText('Average 100.3, the best here');
  await expect(page.locator('.head-reason').last()).toContainText('Average 60.0, which is 40.3 below the best. Times 6.67, that suggests 180, the most allowed.');
  await page.getByRole('button', { name: 'Play without head starts' }).click();
  await expect(page.getByLabel(`${them.name} head start`)).toHaveValue('0');
});

for (const [name, width, height] of [['iPad', 1180, 820], ['iPad mini', 1133, 744], ['phone', 844, 390]]) {
  test(`sideways on ${name}: scores and darts sit side by side`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    await twoPlayers(context, page);
    await chooseRules(page, '501', { 'Open on a double': false, 'Finish on a double': true });
    await page.getByRole('button', { name: 'Start game' }).click();
    const scores = await page.locator('.game-scores').boundingBox();
    const entry = await page.locator('.game-entry').boundingBox();
    expect(entry.x).toBeGreaterThanOrEqual(scores.x + scores.width);
    expect(Math.abs(entry.y - scores.y)).toBeLessThan(1);
    if (height > 700) {
      const abandon = await page.getByRole('button', { name: 'Abandon' }).boundingBox();
      expect(abandon.y + abandon.height).toBeLessThanOrEqual(height); // all of it without scrolling
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('the chalkboard keeps every visit, shows the last ones and scrolls back to the start', async ({ page, context }) => {
  await twoPlayers(context, page);
  await chooseRules(page, '501', { 'Open on a double': false, 'Finish on a double': true });
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('#chalkboard');
  const cell = (round, player) => board.locator('tbody tr').nth(round).locator('td').nth(player);
  await expect(cell(0, 0)).toHaveText('501');

  await dart(page, '20', 'Treble');
  await expect(cell(1, 0).locator('.chalk-score')).toHaveText('60'); // chalked up while still throwing
  await dart(page, '5');
  await dart(page, 'Miss');
  await expect(cell(1, 0).locator('.chalk-score')).toHaveText('65');
  await expect(cell(1, 0).locator('.chalk-left')).toHaveText('436');
  await expect(cell(1, 0).locator('.chalk-darts')).toHaveText('T20 S5 Miss');

  await page.getByRole('button', { name: 'Three-dart total' }).click();
  for (const total of [26, 41, 45, 60, 26, 41, 45, 60, 26, 41]) await typeTotal(page, total);
  await expect(cell(1, 1).locator('.chalk-score')).toHaveText('26');
  await expect(cell(6, 0).locator('.chalk-score')).toHaveText('41');
  await board.scrollIntoViewIfNeeded(); // below the fold on a phone
  await expect(cell(6, 0)).toBeInViewport();
  await expect(cell(1, 0)).not.toBeInViewport();

  // Scrolling back stays put until the next throw.
  await board.evaluate((element) => { element.scrollTop = 0; });
  await page.getByRole('button', { name: 'Dart by dart' }).click();
  await expect.poll(() => board.evaluate((element) => element.scrollTop)).toBe(0);
  await dart(page, '20');
  await expect.poll(() => board.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(cell(6, 1)).toHaveText('');
});

test('a rematch keeps the players and rules, swaps who starts and drops the head start', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  await chooseRules(page, '301', { 'Open on a double': false, 'Finish on a double': false });
  await shortGame(page, meName);
  const left = (name) => page.locator(`[data-player="${name}"] .left`);
  await expect(left(meName)).toHaveText('121');
  await dart(page, '20', 'Treble');
  await dart(page, '20', 'Treble');
  await dart(page, '1');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.locator('#rematch-note')).toContainText(`${themName} starts, no head starts`);
  await page.getByRole('button', { name: 'Rematch' }).click();
  await expect(page.locator('.status')).toContainText(`${themName} to throw`);
  await expect(left(meName)).toHaveText('301');
  await expect(left(themName)).toHaveText('301');
  await expect(page.locator(`[data-player="${meName}"]`)).toContainText('straight out');

  // And back again after that one: 180, then the 121 left.
  await page.getByRole('button', { name: 'Three-dart total' }).click();
  await typeTotal(page, 180);
  await typeTotal(page, 60);
  await page.getByRole('group', { name: 'Winning dart' }).getByRole('button', { name: '3rd dart' }).click();
  await page.getByRole('button', { name: 'Save result' }).click();
  await page.getByRole('button', { name: 'Rematch' }).click();
  await expect(page.locator('.status')).toContainText(`${meName} to throw`);
});

test('a Killer rematch with 3 players keeps the teams and how often the player alone throws', async ({ page, context }) => {
  const { meName, themName } = await twoPlayers(context, page);
  const third = uniqueName('Jo');
  await page.getByLabel('Add a guest').fill(third);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('group', { name: 'Game' }).getByRole('button', { name: 'Killer', exact: true }).click();
  await page.getByRole('group', { name: 'Turns for the player alone' }).getByRole('button', { name: /^Once a round/ }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await dart(page, 'Miss');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'End now' }).click();
  await page.getByRole('button', { name: 'Save result' }).click();
  await page.getByRole('button', { name: 'Rematch' }).click();
  for (const name of [third, themName, meName, third]) {
    await expect(page.locator('.status')).toContainText(`${name} to throw`);
    for (let i = 0; i < 3; i++) await dart(page, 'Miss');
  }
});
