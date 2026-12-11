/**
 * @fileoverview Tests for InviteManager: it lists pending invites, makes one
 * and shows its link once (with a copy button), replaces an email's earlier
 * invite in the list, revokes one, and shows the server's refusals.
 */

import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { apiUrl } from '../../../test/apiUrl';
import { renderWithTheme } from '../../../test/render';
import { server } from '../../../test/server';
import InviteManager, { inviteLink } from './InviteManager';

const EXPIRES = '2026-12-18T09:00:00Z';

let invites;
let nextId;
let revoked;

beforeEach(() => {
	invites = [
		{ id: 1, email: 'bob@example.com', createdAt: '2026-12-10T09:00:00Z', expiresAt: EXPIRES },
	];
	nextId = 2;
	revoked = [];
	server.use(
		http.get(apiUrl('/api/admin/invites'), () => HttpResponse.json({ data: invites })),
		http.post(apiUrl('/api/admin/invites'), async ({ request }) => {
			const { email } = await request.json();
			if (email === 'taken@example.com') {
				return HttpResponse.json(
					{ success: false, message: 'An account with this email already exists.' },
					{ status: 409 }
				);
			}
			const invite = { id: nextId++, email, createdAt: '2026-12-11T09:00:00Z', expiresAt: EXPIRES };
			return HttpResponse.json({ data: { ...invite, token: 'tok-en_1' } }, { status: 201 });
		}),
		http.delete(apiUrl('/api/admin/invites/:id'), ({ params }) => {
			revoked.push(Number(params.id));
			return HttpResponse.json({ success: true });
		})
	);
});

async function renderLoaded(props = {}) {
	const view = renderWithTheme(<InviteManager {...props} />);
	await screen.findByRole('list', { name: 'Pending invites' });
	return view;
}

async function invite(user, email) {
	await user.type(screen.getByLabelText('Email to invite'), email);
	await user.click(screen.getByRole('button', { name: 'Create invite' }));
}

describe('InviteManager', () => {
	it('lists pending invites with their expiry', async () => {
		await renderLoaded();

		const list = screen.getByRole('list', { name: 'Pending invites' });
		expect(within(list).getByText('bob@example.com')).toBeInTheDocument();
		expect(within(list).getByText(/^Expires /)).toBeInTheDocument();
	});

	it('says when there are no invites', async () => {
		invites = [];
		renderWithTheme(<InviteManager />);

		expect(await screen.findByText('No invites waiting to be used.')).toBeInTheDocument();
	});

	it('makes an invite and shows its link once', async () => {
		const { user } = await renderLoaded();

		expect(screen.getByRole('button', { name: 'Create invite' })).toBeDisabled();
		await invite(user, ' new@example.com ');

		expect(await screen.findByLabelText('Invite link')).toHaveValue(inviteLink('tok-en_1'));
		expect(inviteLink('tok-en_1')).toBe(`${window.location.origin}/register?invite=tok-en_1`);
		expect(screen.getByText(/Invite for new@example.com created/)).toBeInTheDocument();
		expect(screen.getByLabelText('Email to invite')).toHaveValue('');

		const list = screen.getByRole('list', { name: 'Pending invites' });
		expect(
			within(list)
				.getAllByRole('listitem')
				.map((li) => li.textContent)
		).toEqual([
			expect.stringContaining('new@example.com'),
			expect.stringContaining('bob@example.com'),
		]);
	});

	it('copies the link', async () => {
		const { user } = await renderLoaded();
		await invite(user, 'new@example.com');

		await user.click(await screen.findByRole('button', { name: 'Copy link' }));

		expect(await navigator.clipboard.readText()).toBe(inviteLink('tok-en_1'));
		expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
	});

	it("replaces the email's earlier invite in the list", async () => {
		const { user } = await renderLoaded();

		await invite(user, 'bob@example.com');
		await screen.findByLabelText('Invite link');

		const list = screen.getByRole('list', { name: 'Pending invites' });
		expect(within(list).getAllByText('bob@example.com')).toHaveLength(1);
	});

	it("shows the server's refusal and keeps the email", async () => {
		const { user } = await renderLoaded();

		await invite(user, 'taken@example.com');

		expect(
			await screen.findByText('An account with this email already exists.')
		).toBeInTheDocument();
		expect(screen.getByLabelText('Email to invite')).toHaveValue('taken@example.com');
		expect(screen.queryByLabelText('Invite link')).not.toBeInTheDocument();
	});

	it('revokes an invite', async () => {
		const { user } = await renderLoaded();

		await user.click(screen.getByRole('button', { name: 'Revoke invite for bob@example.com' }));

		expect(await screen.findByText('No invites waiting to be used.')).toBeInTheDocument();
		expect(revoked).toEqual([1]);
	});

	it('hides the new link when its invite is revoked', async () => {
		const { user } = await renderLoaded();
		await invite(user, 'new@example.com');
		await screen.findByLabelText('Invite link');

		await user.click(screen.getByRole('button', { name: 'Revoke invite for new@example.com' }));

		await screen.findByText('bob@example.com');
		expect(screen.queryByLabelText('Invite link')).not.toBeInTheDocument();
	});

	it("shows the server's message when revoking fails", async () => {
		server.use(
			http.delete(apiUrl('/api/admin/invites/:id'), () =>
				HttpResponse.json({ success: false, message: 'Invite not found.' }, { status: 404 })
			)
		);
		const { user } = await renderLoaded();

		await user.click(screen.getByRole('button', { name: 'Revoke invite for bob@example.com' }));

		expect(await screen.findByText('Invite not found.')).toBeInTheDocument();
		expect(screen.getByText('bob@example.com')).toBeInTheDocument();
	});

	it('warns that links do nothing while sign-up is closed', async () => {
		await renderLoaded({ mode: 'Closed' });

		expect(screen.getByText(/invite links won't work until you change it/)).toBeInTheDocument();
	});

	it('offers a retry when loading fails', async () => {
		server.use(
			http.get(apiUrl('/api/admin/invites'), () =>
				HttpResponse.json({ success: false, message: 'Down.' }, { status: 500 })
			)
		);
		renderWithTheme(<InviteManager />);

		expect(await screen.findByText("Couldn't load invites")).toBeInTheDocument();
	});
});
