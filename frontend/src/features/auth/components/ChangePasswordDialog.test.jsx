/**
 * @fileoverview Tests for ChangePasswordDialog: it sends both passwords,
 * confirms, shows the server's refusal, and starts empty when reopened.
 */

import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiUrl } from '../../../test/apiUrl';
import { renderWithTheme } from '../../../test/render';
import { server } from '../../../test/server';
import ChangePasswordDialog from './ChangePasswordDialog';

let lastBody;

beforeEach(() => {
	lastBody = null;
	server.use(
		http.post(apiUrl('/api/auth/change-password'), async ({ request }) => {
			lastBody = await request.json();
			if (lastBody.currentPassword !== 'old passphrase') {
				return HttpResponse.json(
					{ success: false, message: 'Current password is incorrect.' },
					{ status: 400 }
				);
			}
			return HttpResponse.json({
				success: true,
				message: 'Password changed. Your other devices are signed out.',
			});
		})
	);
});

async function fill(user, current, next) {
	await user.type(screen.getByLabelText(/Current password/), current);
	await user.type(screen.getByLabelText(/New password/), next);
	await user.click(screen.getByRole('button', { name: 'Change password' }));
}

describe('ChangePasswordDialog', () => {
	it('keeps the button disabled until both fields are filled', async () => {
		const { user } = renderWithTheme(<ChangePasswordDialog open onClose={() => {}} />);
		const submit = screen.getByRole('button', { name: 'Change password' });

		expect(screen.getByLabelText(/Current password/)).toHaveFocus();
		expect(submit).toBeDisabled();
		await user.type(screen.getByLabelText(/Current password/), 'x');
		expect(submit).toBeDisabled();
		await user.type(screen.getByLabelText(/New password/), 'y');
		expect(submit).toBeEnabled();
	});

	it('changes the password and confirms', async () => {
		const onClose = vi.fn();
		const { user } = renderWithTheme(<ChangePasswordDialog open onClose={onClose} />);

		await fill(user, 'old passphrase', ' new passphrase ');

		expect(
			await screen.findByText('Password changed. Your other devices are signed out.')
		).toBeInTheDocument();
		expect(lastBody).toEqual({
			currentPassword: 'old passphrase',
			newPassword: ' new passphrase ',
		});

		await user.click(screen.getByRole('button', { name: 'Done' }));
		expect(onClose).toHaveBeenCalled();
	});

	it("shows the server's refusal and keeps what was typed", async () => {
		const { user } = renderWithTheme(<ChangePasswordDialog open onClose={() => {}} />);

		await fill(user, 'wrong', 'new passphrase');

		expect(await screen.findByText('Current password is incorrect.')).toBeInTheDocument();
		expect(screen.getByLabelText(/Current password/)).toHaveValue('wrong');
		expect(screen.getByRole('button', { name: 'Change password' })).toBeEnabled();
	});

	it('starts empty when opened again', async () => {
		const { user, rerender } = renderWithTheme(<ChangePasswordDialog open onClose={() => {}} />);
		await fill(user, 'wrong', 'new passphrase');
		await screen.findByText('Current password is incorrect.');

		rerender(<ChangePasswordDialog open={false} onClose={() => {}} />);
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		rerender(<ChangePasswordDialog open onClose={() => {}} />);

		expect(await screen.findByLabelText(/Current password/)).toHaveValue('');
		expect(screen.queryByText('Current password is incorrect.')).not.toBeInTheDocument();
	});

	it('cancels', async () => {
		const onClose = vi.fn();
		const { user } = renderWithTheme(<ChangePasswordDialog open onClose={onClose} />);

		await user.click(screen.getByRole('button', { name: 'Cancel' }));

		expect(onClose).toHaveBeenCalled();
	});
});
