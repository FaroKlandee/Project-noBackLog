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
let signUp;
let lastRegister;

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
	signUp = { mode: 'Open', inviteEmail: null, token: null };
	lastRegister = null;

	server.use(
		http.get(apiUrl('/api/auth/sign-up'), ({ request }) => {
			const token = new URL(request.url).searchParams.get('invite');
			const valid = token && token === signUp.token && signUp.mode !== 'Closed';
			return HttpResponse.json({
				success: true,
				data: { mode: signUp.mode, invite: valid ? { email: signUp.inviteEmail } : null },
			});
		}),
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
			lastRegister = await request.json();
			if (signUp.mode !== 'Open' && lastRegister.invite !== signUp.token) {
				return HttpResponse.json(
					{ success: false, message: 'Sign-up is by invitation only.' },
					{ status: 403 }
				);
			}
			const { email } = lastRegister;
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
		expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
		expect(screen.getByText('At least 8 characters.')).toBeInTheDocument();

		await user.type(screen.getByLabelText(/Email/), 'new@example.com');
		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Create account' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('says sign-up is closed instead of showing the form', async () => {
		signUp.mode = 'Closed';
		const { user } = renderAt('/register');

		expect(await screen.findByRole('heading', { name: 'Sign-up is closed' })).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();

		await user.click(screen.getByRole('link', { name: 'Sign in' }));
		expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
	});

	it('asks for an invite link while sign-up is invite-only', async () => {
		signUp.mode = 'InviteOnly';
		renderAt('/register');

		expect(
			await screen.findByRole('heading', { name: 'Sign-up is by invitation' })
		).toBeInTheDocument();
		expect(
			screen.getByText('Ask an admin for an invite link to create an account.')
		).toBeInTheDocument();
	});

	it('says an unusable invite link is invalid', async () => {
		signUp = { mode: 'InviteOnly', inviteEmail: 'new@example.com', token: 'good' };
		renderAt('/register?invite=stale');

		expect(
			await screen.findByText(
				'This invite link is invalid, used or expired. Ask an admin for a new one.'
			)
		).toBeInTheDocument();
	});

	it('creates an account from an invite link, with the email filled in', async () => {
		signUp = { mode: 'InviteOnly', inviteEmail: 'new@example.com', token: 'good' };
		const { user, router } = renderAt('/register?invite=good');

		expect(await screen.findByText("You've been invited as new@example.com.")).toBeInTheDocument();
		expect(screen.getByLabelText(/Email/)).toHaveValue('new@example.com');
		expect(screen.getByLabelText(/Password/)).toHaveFocus();

		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Create account' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
		expect(lastRegister).toEqual({ email: 'new@example.com', password: PASSWORD, invite: 'good' });
	});

	it('sends no invite when signing up openly', async () => {
		const { user } = renderAt('/register?invite=unknown');

		await user.type(await screen.findByLabelText(/Email/), 'new@example.com');
		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Create account' }));

		await screen.findByRole('link', { name: 'Sprint 1' });
		expect(lastRegister).toEqual({ email: 'new@example.com', password: PASSWORD });
	});

	it("shows the server's refusal above the form", async () => {
		const { user } = renderAt('/register');
		await screen.findByLabelText(/Email/);
		signUp.mode = 'InviteOnly';

		await user.type(screen.getByLabelText(/Email/), 'new@example.com');
		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Create account' }));

		expect(await screen.findByText('Sign-up is by invitation only.')).toBeInTheDocument();
		expect(screen.getByLabelText(/Email/)).toHaveValue('new@example.com');
	});

	it('shows the form if the sign-up check fails', async () => {
		server.use(
			http.get(apiUrl('/api/auth/sign-up'), () =>
				HttpResponse.json({ success: false, message: 'Down' }, { status: 500 })
			)
		);
		renderAt('/register');

		expect(await screen.findByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
	});

	it('links from account creation back to signing in', async () => {
		const { user } = renderAt('/register');

		await user.click(await screen.findByRole('link', { name: 'Sign in' }));

		expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
	});
});

describe('forgotten password', () => {
	let lastForgot;
	let lastReset;

	beforeEach(() => {
		session = null;
		lastForgot = null;
		lastReset = null;
		server.use(
			http.post(apiUrl('/api/auth/forgot-password'), async ({ request }) => {
				lastForgot = await request.json();
				return HttpResponse.json({ success: true, message: 'A reset link is on its way.' });
			}),
			http.post(apiUrl('/api/auth/reset-password'), async ({ request }) => {
				lastReset = await request.json();
				if (lastReset.token !== 'good') {
					return HttpResponse.json(
						{ success: false, message: 'This reset link is invalid, used or expired.' },
						{ status: 400 }
					);
				}
				return HttpResponse.json({
					success: true,
					message: 'Password changed. Sign in with your new password.',
				});
			})
		);
	});

	it('asks for a reset link from the sign-in page', async () => {
		const { user } = renderAt('/login');

		await user.click(await screen.findByRole('link', { name: 'Forgot password?' }));
		expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument();
		const send = screen.getByRole('button', { name: 'Send reset link' });
		expect(send).toBeDisabled();

		await user.type(screen.getByLabelText(/Email/), ' ada@example.com ');
		await user.click(send);

		expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
		expect(screen.getByText('A reset link is on its way.')).toBeInTheDocument();
		expect(lastForgot).toEqual({ email: 'ada@example.com' });

		await user.click(screen.getByRole('link', { name: 'Sign in' }));
		expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
	});

	it("shows the server's message when asking fails", async () => {
		server.use(
			http.post(apiUrl('/api/auth/forgot-password'), () =>
				HttpResponse.json(
					{ success: false, message: 'Enter a valid email address.' },
					{ status: 400 }
				)
			)
		);
		const { user } = renderAt('/forgot-password');

		await user.type(await screen.findByLabelText(/Email/), 'nope');
		await user.click(screen.getByRole('button', { name: 'Send reset link' }));

		expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
	});

	it('sets a new password from the link, then asks to sign in', async () => {
		const { user, router } = renderAt('/reset-password?user=u%2B1&token=good');

		await user.type(await screen.findByLabelText(/New password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Set new password' }));

		expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
		expect(
			screen.getByText('Password changed. Sign in with your new password.')
		).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/login');
		expect(lastReset).toEqual({ userId: 'u+1', token: 'good', newPassword: PASSWORD });
	});

	it("shows an invalid link's message and offers a new link", async () => {
		const { user } = renderAt('/reset-password?user=u1&token=stale');

		await user.type(await screen.findByLabelText(/New password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Set new password' }));

		expect(
			await screen.findByText('This reset link is invalid, used or expired.')
		).toBeInTheDocument();
		await user.click(screen.getByRole('link', { name: 'Ask for a new reset link' }));
		expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument();
	});

	it('says a link without its token is incomplete', async () => {
		renderAt('/reset-password?user=u1');

		expect(
			await screen.findByRole('heading', { name: 'Reset link incomplete' })
		).toBeInTheDocument();
		expect(screen.queryByLabelText(/New password/)).not.toBeInTheDocument();
	});
});

describe('signed in', () => {
	it('skips the create-account page without an invite', async () => {
		const { router } = renderAt('/register');

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('stops at an invite link to say who is signed in', async () => {
		signUp = { mode: 'InviteOnly', inviteEmail: 'new@example.com', token: 'good' };
		const { router } = renderAt('/register?invite=good');

		expect(
			await screen.findByRole('heading', { name: "You're already signed in" })
		).toBeInTheDocument();
		expect(screen.getByText('ada@example.com')).toBeInTheDocument();
		expect(screen.getByText('new@example.com')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/register');
	});

	it('signs out from an invite link and creates the invited account', async () => {
		signUp = { mode: 'InviteOnly', inviteEmail: 'new@example.com', token: 'good' };
		const { user, router } = renderAt('/register?invite=good');

		await user.click(await screen.findByRole('button', { name: 'Sign out and continue' }));

		expect(await screen.findByText("You've been invited as new@example.com.")).toBeInTheDocument();
		expect(session).toBeNull();
		expect(screen.getByLabelText(/Email/)).toHaveValue('new@example.com');

		await user.type(screen.getByLabelText(/Password/), PASSWORD);
		await user.click(screen.getByRole('button', { name: 'Create account' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
		expect(session).toEqual({ email: 'new@example.com' });
		expect(lastRegister.invite).toBe('good');
	});

	it('goes back to the boards from an invite link', async () => {
		signUp = { mode: 'InviteOnly', inviteEmail: 'new@example.com', token: 'good' };
		const { user, router } = renderAt('/register?invite=good');

		await user.click(await screen.findByRole('link', { name: 'Back to your boards' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
		expect(session).toEqual({ email: 'ada@example.com' });
	});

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

	it('opens the change-password dialog from the account menu', async () => {
		const { user } = renderAt('/boards');

		await user.click(await screen.findByRole('button', { name: 'Account' }));
		await user.click(screen.getByRole('menuitem', { name: 'Change password' }));

		expect(await screen.findByRole('dialog', { name: 'Change password' })).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
	});

	describe('deleting your account', () => {
		beforeEach(() => {
			server.use(
				http.post(apiUrl('/api/auth/delete-account'), async ({ request }) => {
					const { password } = await request.json();
					if (password !== PASSWORD) {
						return HttpResponse.json(
							{ success: false, message: 'Password is incorrect.' },
							{ status: 400 }
						);
					}
					session = null;
					return HttpResponse.json({
						success: true,
						message: 'Your account and boards are deleted.',
					});
				})
			);
		});

		async function openDialog() {
			const view = renderAt('/boards');
			await view.user.click(await screen.findByRole('button', { name: 'Account' }));
			await view.user.click(screen.getByRole('menuitem', { name: 'Delete account' }));
			await screen.findByRole('dialog', { name: 'Delete your account?' });
			return view;
		}

		it('says what is lost, deletes, and confirms on the sign-in page', async () => {
			const { user, router } = await openDialog();
			expect(await screen.findByText(/and your 1 board, with every list/)).toBeInTheDocument();
			expect(screen.getByRole('button', { name: 'Delete account' })).toBeDisabled();

			await user.type(screen.getByLabelText(/Password/), PASSWORD);
			await user.click(screen.getByRole('button', { name: 'Delete account' }));

			expect(await screen.findByText('Your account and boards are deleted.')).toBeInTheDocument();
			expect(router.state.location.pathname).toBe('/login');
			expect(router.state.location.state).toEqual({
				notice: 'Your account and boards are deleted.',
			});
		});

		it('stays signed in after a wrong password', async () => {
			const { user, router } = await openDialog();

			await user.type(screen.getByLabelText(/Password/), 'wrong');
			await user.click(screen.getByRole('button', { name: 'Delete account' }));

			expect(await screen.findByText('Password is incorrect.')).toBeInTheDocument();
			expect(router.state.location.pathname).toBe('/boards');
			expect(session).not.toBeNull();
		});

		it('starts empty when opened again, and warns even if the boards fail to load', async () => {
			const { user } = await openDialog();
			await user.type(screen.getByLabelText(/Password/), 'typed');
			await user.click(screen.getByRole('button', { name: 'Cancel' }));
			await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

			server.use(http.get(apiUrl('/api/boards/'), () => HttpResponse.error()));
			await user.click(screen.getByRole('button', { name: 'Account' }));
			await user.click(screen.getByRole('menuitem', { name: 'Delete account' }));

			expect(await screen.findByLabelText(/Password/)).toHaveValue('');
			expect(screen.getByText(/and all your boards/)).toBeInTheDocument();
		});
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
			http.get(apiUrl('/api/admin/settings/sign-up'), () =>
				HttpResponse.json({ data: { mode: 'Open' } })
			),
			http.get(apiUrl('/api/admin/invites'), () => HttpResponse.json({ data: [] })),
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
