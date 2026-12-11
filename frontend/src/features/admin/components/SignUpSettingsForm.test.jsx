/**
 * @fileoverview Tests for SignUpSettingsForm: it shows the saved mode, saves
 * a new one and reports it, and shows a failed load or save.
 */

import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiUrl } from '../../../test/apiUrl';
import { renderWithTheme } from '../../../test/render';
import { server } from '../../../test/server';
import SignUpSettingsForm from './SignUpSettingsForm';

let saved;
let lastPut;

beforeEach(() => {
	saved = 'Open';
	lastPut = null;
	server.use(
		http.get(apiUrl('/api/admin/settings/sign-up'), () =>
			HttpResponse.json({ data: { mode: saved } })
		),
		http.put(apiUrl('/api/admin/settings/sign-up'), async ({ request }) => {
			lastPut = await request.json();
			saved = lastPut.mode;
			return HttpResponse.json({ success: true, data: { mode: saved } });
		})
	);
});

describe('SignUpSettingsForm', () => {
	it('shows the saved mode, with nothing to save yet', async () => {
		const onChange = vi.fn();
		renderWithTheme(<SignUpSettingsForm onChange={onChange} />);

		expect(await screen.findByRole('radio', { name: /Anyone/ })).toBeChecked();
		expect(screen.getByRole('radio', { name: /Invite only/ })).not.toBeChecked();
		expect(screen.getByRole('button', { name: 'Save sign-up setting' })).toBeDisabled();
		expect(onChange).toHaveBeenCalledWith('Open');
	});

	it('saves a new mode and tells the page', async () => {
		const onChange = vi.fn();
		const { user } = renderWithTheme(<SignUpSettingsForm onChange={onChange} />);

		await user.click(await screen.findByRole('radio', { name: /Invite only/ }));
		await user.click(screen.getByRole('button', { name: 'Save sign-up setting' }));

		expect(await screen.findByText('Saved. Existing accounts are unaffected.')).toBeInTheDocument();
		expect(lastPut).toEqual({ mode: 'InviteOnly' });
		expect(onChange).toHaveBeenLastCalledWith('InviteOnly');
		expect(screen.getByRole('button', { name: 'Save sign-up setting' })).toBeDisabled();
	});

	it('hides the confirmation once the choice changes again', async () => {
		const { user } = renderWithTheme(<SignUpSettingsForm />);

		await user.click(await screen.findByRole('radio', { name: /Nobody/ }));
		await user.click(screen.getByRole('button', { name: 'Save sign-up setting' }));
		await screen.findByText('Saved. Existing accounts are unaffected.');
		await user.click(screen.getByRole('radio', { name: /Anyone/ }));

		expect(screen.queryByText('Saved. Existing accounts are unaffected.')).not.toBeInTheDocument();
	});

	it("shows the server's message when saving fails", async () => {
		server.use(
			http.put(apiUrl('/api/admin/settings/sign-up'), () =>
				HttpResponse.json({ success: false, message: 'Nope.' }, { status: 400 })
			)
		);
		const { user } = renderWithTheme(<SignUpSettingsForm />);

		await user.click(await screen.findByRole('radio', { name: /Nobody/ }));
		await user.click(screen.getByRole('button', { name: 'Save sign-up setting' }));

		expect(await screen.findByText('Nope.')).toBeInTheDocument();
		expect(screen.getByRole('radio', { name: /Nobody/ })).toBeChecked();
	});

	it('offers a retry when loading fails', async () => {
		server.use(
			http.get(apiUrl('/api/admin/settings/sign-up'), () =>
				HttpResponse.json({ success: false, message: 'Down.' }, { status: 500 })
			)
		);
		const { user } = renderWithTheme(<SignUpSettingsForm />);

		expect(await screen.findByText("Couldn't load the sign-up setting")).toBeInTheDocument();

		server.use(
			http.get(apiUrl('/api/admin/settings/sign-up'), () =>
				HttpResponse.json({ data: { mode: 'Closed' } })
			)
		);
		await user.click(screen.getByRole('button', { name: /Try again|Retry/ }));

		expect(await screen.findByRole('radio', { name: /Nobody/ })).toBeChecked();
	});
});
