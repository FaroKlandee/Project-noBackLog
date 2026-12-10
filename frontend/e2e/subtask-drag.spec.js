/**
 * @file subtask-drag.spec.js
 * @description Dragging a card's subtasks into a new order, in a real browser.
 *
 * SubtaskSection.test.jsx covers what the drag handlers do with a given event.
 * These cover what jsdom can't: that pressing a row's grip starts a drag
 * inside the card dialog, that it lands where it's dropped, and that Escape
 * cancels a keyboard drag without also closing the dialog.
 */
import { expect, test } from '@playwright/test';
import { cardItem, dragKey, openBoard } from './support/board';

/** Open Card A's dialog and wait for its subtasks. */
async function openCardA(page) {
	const writes = await openBoard(page);
	await cardItem(page, 'Card A').click();
	const dialog = page.getByRole('dialog', { name: 'Card A' });
	await expect(dialog.getByRole('checkbox', { name: 'Done: Third' })).toBeVisible();
	return { writes, dialog };
}

/** Subtask titles, top to bottom. */
function subtaskOrder(dialog) {
	return dialog
		.getByRole('checkbox')
		.evaluateAll((boxes) => boxes.map((box) => box.ariaLabel.replace('Done: ', '')));
}

const reorderOf = (body) => [{ path: '/api/cards/11/subtasks/reorder', body }];

test('drags a subtask by its grip to a new place', async ({ page }) => {
	const { writes, dialog } = await openCardA(page);

	/* The mouse doesn't scroll, and the subtasks start below the dialog's fold. */
	await dialog.getByRole('textbox', { name: 'New subtask' }).scrollIntoViewIfNeeded();
	const grip = await dialog.getByRole('button', { name: 'Reorder subtask: First' }).boundingBox();
	const target = await dialog.getByRole('checkbox', { name: 'Done: Third' }).boundingBox();
	await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
	await page.mouse.down();
	await page.mouse.move(grip.x + grip.width / 2, target.y + target.height * 0.8, { steps: 15 });
	await page.waitForTimeout(100);
	await page.mouse.move(grip.x + grip.width / 2 + 1, target.y + target.height * 0.8 + 1);
	await page.waitForTimeout(100);
	await page.mouse.up();

	await expect.poll(() => subtaskOrder(dialog)).toEqual(['Second', 'Third', 'First']);
	await expect.poll(() => writes).toEqual(reorderOf([32, 33, 31]));
});

test('moves a subtask with the keyboard', async ({ page }) => {
	const { writes, dialog } = await openCardA(page);

	await dialog.getByRole('button', { name: 'Reorder subtask: First' }).focus();
	await dragKey(page, 'Space');
	await dragKey(page, 'ArrowDown');
	await dragKey(page, 'Space');

	await expect.poll(() => subtaskOrder(dialog)).toEqual(['Second', 'First', 'Third']);
	await expect.poll(() => writes).toEqual(reorderOf([32, 31, 33]));
});

test('Escape cancels a keyboard drag and leaves the dialog open', async ({ page }) => {
	const { writes, dialog } = await openCardA(page);

	await dialog.getByRole('button', { name: 'Reorder subtask: First' }).focus();
	await dragKey(page, 'Space');
	await dragKey(page, 'ArrowDown');
	/* The drag has really moved something, so the cancel below is tested. */
	await expect.poll(() => subtaskOrder(dialog)).toEqual(['Second', 'First', 'Third']);

	await dragKey(page, 'Escape');

	await expect.poll(() => subtaskOrder(dialog)).toEqual(['First', 'Second', 'Third']);
	await expect(dialog).toBeVisible();
	expect(writes).toEqual([]);
});
