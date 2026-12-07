/**
 * @fileoverview Tests for TimeTrackingSettingsForm: it loads the limits in
 * effect, validates both fields against the API's ranges, saves them, and
 * shows a failed load or save.
 */

import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { apiUrl } from '../../../test/apiUrl';
import { renderWithTheme } from '../../../test/render';
import { server } from '../../../test/server';
import TimeTrackingSettingsForm from './TimeTrackingSettingsForm';

let saved;
let lastPut;

beforeEach(() => {
	saved = { maxEntriesPerCard: 5, maxRunningTimers: 2 };
	lastPut = null;
	server.use(
		http.get(apiUrl('/api/timelogs/settings'), () => HttpResponse.json({ data: saved })),
		http.put(apiUrl('/api/admin/settings/time-tracking'), async ({ request }) => {
			lastPut = await request.json();
			saved = lastPut;
			return HttpResponse.json({ success: true, data: saved });
		})
	);
});

async function renderLoaded() {
	const view = renderWithTheme(<TimeTrackingSettingsForm />);
	const entries = await screen.findByLabelText('Entries per card');
	const running = screen.getByLabelText('Running timers per user');
	const save = screen.getByRole('button', { name: 'Save limits' });
	return { ...view, entries, running, save };
}

describe('TimeTrackingSettingsForm', () => {
	it('shows the limits in effect, with nothing to save yet', async () => {
		const { entries, running, save } = await renderLoaded();

		expect(entries).toHaveValue(5);
		expect(running).toHaveValue(2);
		expect(save).toBeDisabled();
	});

	it('saves changed limits and confirms', async () => {
		const { user, entries, running, save } = await renderLoaded();

		await user.clear(entries);
		await user.type(entries, '12');
		await user.clear(running);
		await user.type(running, '4');
		await user.click(save);

		expect(
			await screen.findByText('Saved. The new limits apply to everyone now.')
		).toBeInTheDocument();
		expect(lastPut).toEqual({ maxEntriesPerCard: 12, maxRunningTimers: 4 });
		expect(save).toBeDisabled();
	});

	it.each([
		['Entries per card', '0', 'Enter a whole number from 1 to 100.'],
		['Entries per card', '101', 'Enter a whole number from 1 to 100.'],
		['Entries per card', '2.5', 'Enter a whole number from 1 to 100.'],
		['Running timers per user', '21', 'Enter a whole number from 1 to 20.'],
		['Running timers per user', '', 'Enter a whole number from 1 to 20.'],
	])('refuses %s = "%s"', async (label, text, message) => {
		const { user, save } = await renderLoaded();

		const field = screen.getByLabelText(label);
		await user.clear(field);
		if (text) await user.type(field, text);

		expect(screen.getByText(message)).toBeInTheDocument();
		expect(save).toBeDisabled();
	});

	it('accepts the bounds', async () => {
		const { user, entries, running, save } = await renderLoaded();

		await user.clear(entries);
		await user.type(entries, '100');
		await user.clear(running);
		await user.type(running, '1');

		expect(save).toBeEnabled();
	});

	it("shows the server's message when saving fails and keeps the values", async () => {
		server.use(
			http.put(apiUrl('/api/admin/settings/time-tracking'), () =>
				HttpResponse.json(
					{ success: false, message: "You don't have access to this." },
					{ status: 403 }
				)
			)
		);
		const { user, entries, save } = await renderLoaded();

		await user.clear(entries);
		await user.type(entries, '9');
		await user.click(save);

		expect(await screen.findByRole('alert')).toHaveTextContent("You don't have access to this.");
		expect(entries).toHaveValue(9);
		expect(save).toBeEnabled();
	});

	it('shows a failed load with a working Retry', async () => {
		let fail = true;
		server.use(
			http.get(apiUrl('/api/timelogs/settings'), () =>
				fail
					? HttpResponse.json({ success: false, message: 'Server down' }, { status: 500 })
					: HttpResponse.json({ data: saved })
			)
		);
		const { user } = renderWithTheme(<TimeTrackingSettingsForm />);

		expect(await screen.findByText("Couldn't load the time-tracking limits")).toBeInTheDocument();
		fail = false;
		await user.click(screen.getByRole('button', { name: 'Retry' }));

		expect(await screen.findByLabelText('Entries per card')).toHaveValue(5);
	});
});
