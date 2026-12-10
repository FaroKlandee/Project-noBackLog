/**
 * @file add-card.spec.js
 * @description The add-card form with real clicks and keys, in a real browser.
 *
 * ListColumn.test.jsx covers the form's logic. This covers focus, which jsdom
 * gets wrong: a focused button that becomes disabled loses focus to nowhere in
 * a real browser, and that used to close the form mid-create. Escape is here
 * too, because the priority menu is a portal whose keys reach the form.
 */
import { expect, test } from '@playwright/test';
import { column, openBoard } from './support/board';

test.describe('adding a card', () => {
	test('creates a card with Enter alone, and keeps the form open for the next one', async ({
		page,
	}) => {
		await openBoard(page);
		const toDo = column(page, 'To Do');

		await toDo.getByRole('button', { name: 'Add card' }).click();
		const title = toDo.getByRole('textbox', { name: 'Card title' });
		await title.fill('Keyboard card');
		await page.keyboard.press('Enter');
		await expect(toDo.getByRole('combobox', { name: 'Priority' })).toBeFocused();

		await page.keyboard.press('Enter');
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Enter');
		const add = toDo.getByRole('button', { name: 'Add', exact: true });
		await expect(add).toBeFocused();
		await expect(toDo.getByRole('combobox', { name: 'Priority' })).toHaveText('High');

		await page.keyboard.press('Enter');

		await expect(
			toDo.locator('[data-card-item]').filter({ hasText: 'Keyboard card' })
		).toBeVisible();
		await expect(title).toBeFocused();
		await expect(title).toHaveValue('');
	});

	test('keeps the form open after clicking Add', async ({ page }) => {
		await openBoard(page);
		const toDo = column(page, 'To Do');

		await toDo.getByRole('button', { name: 'Add card' }).click();
		const title = toDo.getByRole('textbox', { name: 'Card title' });
		await title.fill('Clicked card');
		await toDo.getByRole('button', { name: 'Add', exact: true }).click();

		await expect(
			toDo.locator('[data-card-item]').filter({ hasText: 'Clicked card' })
		).toBeVisible();
		await expect(title).toBeFocused();
	});

	test('Escape closes the priority menu first, then cancels the form', async ({ page }) => {
		await openBoard(page);
		const toDo = column(page, 'To Do');
		const openForm = toDo.getByRole('button', { name: 'Add card' });

		await openForm.click();
		const title = toDo.getByRole('textbox', { name: 'Card title' });
		await title.fill('Never mind');
		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await expect(page.getByRole('listbox')).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(page.getByRole('listbox')).toBeHidden();
		await expect(title).toHaveValue('Never mind');

		await page.keyboard.press('Escape');
		await expect(title).toBeHidden();
		await expect(openForm).toBeFocused();
		await expect(toDo.locator('[data-card-item]').filter({ hasText: 'Never mind' })).toHaveCount(0);
	});
});
