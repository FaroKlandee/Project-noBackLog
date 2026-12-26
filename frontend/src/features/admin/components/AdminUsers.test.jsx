/**
 * @fileoverview Tests for AdminUsers: the accounts list with an Admin switch
 * each, the only admin's switch locked on, the confirmation before removing
 * your own admin access, removing an account, and a refused change.
 */

import { ThemeProvider } from '@mui/material';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import theme from '../../../app/theme';
import { apiUrl } from '../../../test/apiUrl';
import { TEST_USER, renderWithTheme } from '../../../test/render';
import { server } from '../../../test/server';
import { AuthContext } from '../../auth/index.js';
import AdminUsers from './AdminUsers';

let accounts;

beforeEach(() => {
	accounts = [
		{ id: 'me', email: TEST_USER.email, isAdmin: true, boardCount: 1 },
		{ id: 'u2', email: 'bob@example.com', isAdmin: false, boardCount: 3 },
	];
	server.use(
		http.get(apiUrl('/api/admin/users'), () => HttpResponse.json({ data: accounts })),
		http.put(apiUrl('/api/admin/users/:id/admin'), async ({ params, request }) => {
			const { isAdmin } = await request.json();
			accounts = accounts.map((a) => (a.id === params.id ? { ...a, isAdmin } : a));
			return HttpResponse.json({ data: accounts.find((a) => a.id === params.id) });
		}),
		http.delete(apiUrl('/api/admin/users/:id'), ({ params }) => {
			accounts = accounts.filter((a) => a.id !== params.id);
			return HttpResponse.json({ success: true, message: 'Account removed.' });
		})
	);
});

/** Renders with a signed-in admin whose refreshUser is a spy. */
function renderAsAdmin() {
	const refreshUser = vi.fn(async () => {});
	const auth = {
		status: 'signedIn',
		user: { ...TEST_USER, isAdmin: true },
		signIn: async () => {},
		register: async () => {},
		signOut: async () => {},
		refreshUser,
	};
	render(
		<ThemeProvider theme={theme}>
			<AuthContext.Provider value={auth}>
				<AdminUsers />
			</AuthContext.Provider>
		</ThemeProvider>
	);
	return { user: userEvent.setup({ delay: null }), refreshUser };
}

const adminSwitch = (email) => screen.findByRole('switch', { name: `Admin: ${email}` });

describe('AdminUsers', () => {
	it('lists every account with its admin state and marks you', async () => {
		renderWithTheme(<AdminUsers />);

		expect(await adminSwitch(TEST_USER.email)).toBeChecked();
		expect(await adminSwitch('bob@example.com')).not.toBeChecked();
		expect(screen.getByText(/^You/)).toBeInTheDocument();
	});

	it('locks the only admin on', async () => {
		renderWithTheme(<AdminUsers />);

		expect(await adminSwitch(TEST_USER.email)).toBeDisabled();
		expect(screen.getByText(/The only admin/)).toBeInTheDocument();
		expect(await adminSwitch('bob@example.com')).toBeEnabled();
	});

	it('grants admin to another account', async () => {
		const { user } = renderWithTheme(<AdminUsers />);

		await user.click(await adminSwitch('bob@example.com'));

		expect(await adminSwitch('bob@example.com')).toBeChecked();
		expect(accounts[1].isAdmin).toBe(true);
		/* Now there are two admins, so neither is locked. */
		expect(await adminSwitch(TEST_USER.email)).toBeEnabled();
	});

	it('asks before removing your own admin access, and does nothing on Cancel', async () => {
		accounts[1].isAdmin = true;
		const { user, refreshUser } = renderAsAdmin();

		await user.click(await adminSwitch(TEST_USER.email));
		expect(
			screen.getByRole('heading', { name: 'Remove your own admin access?' })
		).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: 'Cancel' }));

		expect(await adminSwitch(TEST_USER.email)).toBeChecked();
		expect(accounts[0].isAdmin).toBe(true);
		expect(refreshUser).not.toHaveBeenCalled();
	});

	it('removes your own admin access after confirming and refreshes who you are', async () => {
		accounts[1].isAdmin = true;
		const { user, refreshUser } = renderAsAdmin();

		await user.click(await adminSwitch(TEST_USER.email));
		await user.click(screen.getByRole('button', { name: 'Remove' }));

		expect(await adminSwitch(TEST_USER.email)).not.toBeChecked();
		expect(refreshUser).toHaveBeenCalledOnce();
	});

	it("revokes someone else's admin access without asking", async () => {
		accounts[1].isAdmin = true;
		const { user } = renderWithTheme(<AdminUsers />);

		await user.click(await adminSwitch('bob@example.com'));

		expect(await adminSwitch('bob@example.com')).not.toBeChecked();
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it("shows the server's message when a change is refused", async () => {
		server.use(
			http.put(apiUrl('/api/admin/users/:id/admin'), () =>
				HttpResponse.json(
					{ success: false, message: 'There must be at least one admin.' },
					{ status: 409 }
				)
			)
		);
		accounts[1].isAdmin = true;
		const { user } = renderWithTheme(<AdminUsers />);

		await user.click(await adminSwitch('bob@example.com'));

		expect(await screen.findByRole('alert')).toHaveTextContent('There must be at least one admin.');
		expect(await adminSwitch('bob@example.com')).toBeChecked();
	});

	it('removes an account after confirming, saying how many boards go with it', async () => {
		const { user } = renderWithTheme(<AdminUsers />);

		await user.click(await screen.findByRole('button', { name: 'Remove bob@example.com' }));
		const dialog = screen.getByRole('dialog', { name: 'Remove bob@example.com?' });
		expect(dialog).toHaveTextContent('their account and their 3 boards');
		await user.click(screen.getByRole('button', { name: 'Remove account' }));

		await waitFor(() => expect(screen.queryByText('bob@example.com')).not.toBeInTheDocument());
		expect(accounts.map((a) => a.id)).toEqual(['me']);
		expect(await adminSwitch(TEST_USER.email)).toBeInTheDocument();
	});

	it('removes nothing on Cancel', async () => {
		const { user } = renderWithTheme(<AdminUsers />);

		await user.click(await screen.findByRole('button', { name: 'Remove bob@example.com' }));
		await user.click(screen.getByRole('button', { name: 'Cancel' }));

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
		expect(accounts).toHaveLength(2);
		expect(screen.getByText('bob@example.com')).toBeInTheDocument();
	});

	it('offers no remove button for your own account', async () => {
		renderWithTheme(<AdminUsers />);

		await screen.findByRole('button', { name: 'Remove bob@example.com' });
		expect(
			screen.queryByRole('button', { name: `Remove ${TEST_USER.email}` })
		).not.toBeInTheDocument();
	});

	it("keeps the account and shows the server's message when removal is refused", async () => {
		server.use(
			http.delete(apiUrl('/api/admin/users/:id'), () =>
				HttpResponse.json({ success: false, message: 'Server down' }, { status: 500 })
			)
		);
		const { user } = renderWithTheme(<AdminUsers />);

		await user.click(await screen.findByRole('button', { name: 'Remove bob@example.com' }));
		await user.click(screen.getByRole('button', { name: 'Remove account' }));

		expect(await screen.findByText('Server down')).toBeInTheDocument();
		expect(screen.getByText('bob@example.com')).toBeInTheDocument();
	});

	it('shows a failed load with a working Retry', async () => {
		let fail = true;
		server.use(
			http.get(apiUrl('/api/admin/users'), () =>
				fail
					? HttpResponse.json({ success: false, message: 'Server down' }, { status: 500 })
					: HttpResponse.json({ data: accounts })
			)
		);
		const { user } = renderWithTheme(<AdminUsers />);

		expect(await screen.findByText("Couldn't load accounts")).toBeInTheDocument();
		fail = false;
		await user.click(screen.getByRole('button', { name: 'Retry' }));

		expect(await adminSwitch('bob@example.com')).toBeInTheDocument();
	});
});
