/**
 * @fileoverview Tests for the app's route table (`routes.jsx`): the site root
 * redirects to the boards list, an unknown URL gets the not-found page rather
 * than React Router's developer error screen, and the boards pages are only
 * reachable signed in — with sign-in, account creation, sign-out and an
 * expired session all routed correctly.
 *
 * The real `routes` array (with its real AuthProvider) is mounted in a memory
 * router, against an MSW stand-in for the backend (see src/test/server.js).
 * `session` plays the API's cookie: it holds who is signed in.
 */

import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { apiUrl } from '../test/apiUrl';
import { renderWithTheme } from '../test/render';
import { server } from '../test/server';
import { routes } from './routes';

const PASSWORD = 'correct horse';

let session;

/** Mount the app's routes at `path`; returns the router to read its location. */
function renderAt(path) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	const view = renderWithTheme(<RouterProvider router={router} />);
	return { ...view, router };
}

const signedOut = () =>
	HttpResponse.json({ success: false, message: 'Sign in to continue.' }, { status: 401 });

beforeEach(() => {
	session = { email: 'ada@example.com' };

	server.use(
		http.get(apiUrl('/api/auth/me'), () =>
			session ? HttpResponse.json({ success: true, data: session }) : signedOut()
		),
		http.post(apiUrl('/api/auth/login'), async ({ request }) => {
			const { email, password } = await request.json();
			if (password !== PASSWORD) {
				return HttpResponse.json(
					{ success: false, message: 'Email or password is incorrect.' },
					{ status: 401 }
				);
			}
			session = { email };
			return HttpResponse.json({ success: true, data: session });
		}),
		http.post(apiUrl('/api/auth/register'), async ({ request }) => {
			const { email } = await request.json();
			session = { email };
			return HttpResponse.json({ success: true, data: session }, { status: 201 });
		}),
		http.post(apiUrl('/api/auth/logout'), () => {
			session = null;
			return HttpResponse.json({ success: true });
		}),
		http.get(apiUrl('/api/boards/'), () =>
			session ? HttpResponse.json({ data: [{ id: 1, name: 'Sprint 1' }] }) : signedOut()
		)
	);
});

describe('routes', () => {
	it('redirects the site root to the boards list', async () => {
		const { router } = renderAt('/');

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('shows the not-found page for an unknown URL', () => {
		renderAt('/no/such/page');

		expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Go to boards' })).toHaveAttribute('href', '/boards');
	});

	it('takes the not-found page back to the boards list', async () => {
		const { user, router } = renderAt('/nowhere');

		await user.click(screen.getByRole('link', { name: 'Go to boards' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('shows the signed-in email in the account menu', async () => {
		const { user } = renderAt('/boards');

		await user.click(await screen.findByRole('button', { name: 'Account' }));

		expect(screen.getByText('ada@example.com')).toBeInTheDocument();
	});
});

describe('signing in', () => {
	beforeEach(() => {
		session = null;
	});

	it('waits for the session check before deciding', () => {
		renderAt('/boards');

		expect(screen.getByLabelText('Checking your session…')).toBeInTheDocument();
	});

	it('sends a signed-out visitor to the sign-in page', async () => {
		const { router } = renderAt('/boards/7?card=3');

		expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/login');
	});

	it('returns to the page asked for after signing in', async () => {
		server.use(
			http.get(apiUrl('/api/boards/7'), () =>
				HttpResponse.json({ data: { id: 7, name: 'Roadmap' } })
			),
			http.get(apiUrl('/api/lists'), () => HttpResponse.json({ data: [] })),
			http.get(apiUrl('/api/cards'), () => HttpResponse.json({ data: [] }))
		);
		const { user, router } = renderAt('/boards/7');

		await user.type(await screen.findByLabelText(/Email/), 'ada@example.com');
		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Sign in' }));

		expect(await screen.findByText('Roadmap')).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards/7');
	});

	it('goes to the boards list when signing in directly', async () => {
		const { user, router } = renderAt('/login');

		await user.type(await screen.findByLabelText(/Email/), '  ada@example.com  ');
		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Sign in' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it("shows the server's message on a wrong password and keeps the email", async () => {
		const { user, router } = renderAt('/login');

		await user.type(await screen.findByLabelText(/Email/), 'ada@example.com');
		await user.type(screen.getByLabelText(/Password/), 'wrong');
		await user.click(screen.getByRole('button', { name: 'Sign in' }));

		expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
		expect(screen.getByLabelText(/Email/)).toHaveValue('ada@example.com');
		expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
		expect(router.state.location.pathname).toBe('/login');
	});

	it('keeps the submit button disabled until both fields are filled', async () => {
		const { user } = renderAt('/login');

		const submit = await screen.findByRole('button', { name: 'Sign in' });
		expect(submit).toBeDisabled();

		await user.type(screen.getByLabelText(/Email/), 'ada@example.com');
		expect(submit).toBeDisabled();

		await user.type(screen.getByLabelText(/Password/), 'x');
		expect(submit).toBeEnabled();
	});

	it('creates an account and signs straight in', async () => {
		const { user, router } = renderAt('/login');

		await user.click(await screen.findByRole('link', { name: 'Create one' }));
		expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
		expect(screen.getByText('At least 8 characters.')).toBeInTheDocument();

		await user.type(screen.getByLabelText(/Email/), 'new@example.com');
		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Create account' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('links from account creation back to signing in', async () => {
		const { user } = renderAt('/register');

		await user.click(await screen.findByRole('link', { name: 'Sign in' }));

		expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
	});
});

describe('signed in', () => {
	it('skips the sign-in page', async () => {
		const { router } = renderAt('/login');

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('signs out from the account menu', async () => {
		const { user, router } = renderAt('/boards');

		await user.click(await screen.findByRole('button', { name: 'Account' }));
		await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));

		expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/login');
		expect(session).toBeNull();
	});

	it('signs out locally even when the sign-out request fails', async () => {
		server.use(http.post(apiUrl('/api/auth/logout'), () => HttpResponse.error()));
		const { user, router } = renderAt('/boards');

		await user.click(await screen.findByRole('button', { name: 'Account' }));
		await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));

		await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
	});

	it('goes to the sign-in page when the session expires mid-use', async () => {
		const { router } = renderAt('/boards');
		await screen.findByRole('link', { name: 'Sprint 1' });

		/* The cookie expires; the next page's requests get a 401. */
		session = null;
		server.use(
			http.get(apiUrl('/api/boards/7'), signedOut),
			http.get(apiUrl('/api/lists'), signedOut),
			http.get(apiUrl('/api/cards'), signedOut)
		);
		await router.navigate('/boards/7');

		expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/login');
	});
});

describe('admin settings', () => {
	let accounts;

	beforeEach(() => {
		session = { email: 'ada@example.com', isAdmin: true };
		accounts = [
			{ id: 'u1', email: 'ada@example.com', isAdmin: true },
			{ id: 'u2', email: 'bob@example.com', isAdmin: true },
		];

		server.use(
			http.get(apiUrl('/api/auth/me'), () =>
				HttpResponse.json({
					success: true,
					data: { ...session, isAdmin: accounts.find((a) => a.email === session.email).isAdmin },
				})
			),
			http.get(apiUrl('/api/timelogs/settings'), () =>
				HttpResponse.json({ data: { maxEntriesPerCard: 5, maxRunningTimers: 2 } })
			),
			http.get(apiUrl('/api/admin/users'), () => HttpResponse.json({ data: accounts })),
			http.put(apiUrl('/api/admin/users/:id/admin'), async ({ params, request }) => {
				const { isAdmin } = await request.json();
				accounts = accounts.map((a) => (a.id === params.id ? { ...a, isAdmin } : a));
				return HttpResponse.json({ data: accounts.find((a) => a.id === params.id) });
			})
		);
	});

	it('opens the settings page from the account menu for an admin', async () => {
		const { user, router } = renderAt('/boards');

		await user.click(await screen.findByRole('button', { name: 'Account' }));
		await user.click(screen.getByRole('menuitem', { name: 'Settings' }));

		expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/settings');
		expect(await screen.findByLabelText('Entries per card')).toHaveValue(5);
	});

	it('has no Settings item for someone who is not an admin', async () => {
		accounts[0].isAdmin = false;
		const { user } = renderAt('/boards');

		await user.click(await screen.findByRole('button', { name: 'Account' }));

		expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument();
		expect(screen.queryByRole('menuitem', { name: 'Settings' })).not.toBeInTheDocument();
	});

	it('sends someone who is not an admin from /settings to the boards list', async () => {
		accounts[0].isAdmin = false;
		const { router } = renderAt('/settings');

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('leaves the page after an admin removes their own admin access', async () => {
		const { user, router } = renderAt('/settings');

		await user.click(await screen.findByRole('switch', { name: 'Admin: ada@example.com' }));
		await user.click(screen.getByRole('button', { name: 'Remove' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
		expect(accounts[0].isAdmin).toBe(false);
	});

	it('goes back to the boards list from the settings page', async () => {
		const { user, router } = renderAt('/settings');

		await user.click(await screen.findByRole('link', { name: 'Boards' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});
});
