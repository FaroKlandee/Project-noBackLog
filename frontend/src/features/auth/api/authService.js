/**
 * @fileoverview Service functions for /api/auth: the signed-in user, sign-in,
 * account creation and sign-out.
 *
 * The session itself is an HttpOnly cookie the API sets and the browser sends
 * (api.js uses `credentials: 'include'`), so nothing here stores a token.
 * Each function resolves with the API envelope, like the other services.
 */

import api from '../../../shared/api/api';

/**
 * The signed-in user (`{ data: { email, isAdmin } }`); rejects with status 401
 * when signed out. `isAdmin` is read fresh from the database each time.
 */
export function getCurrentUser() {
	return api.get('/api/auth/me');
}

/** Signs in; rejects with the server's message on a wrong password or lockout. */
export function login(email, password) {
	return api.post('/api/auth/login', { email, password });
}

/**
 * Creates an account and signs it in. `invite` is the token from an invite
 * link, needed while sign-up is invite-only; rejects with the server's
 * message (403) when the sign-up policy refuses.
 */
export function register(email, password, invite) {
	return api.post('/api/auth/register', invite ? { email, password, invite } : { email, password });
}

/**
 * Whether the create-account page can be used: `{ mode, invite }`, where
 * mode is 'Open', 'InviteOnly' or 'Closed', and invite is `{ email }` when
 * the given token is a usable invite (otherwise null).
 *
 * @param {string|null} [invite]
 * @returns {Promise<{ data: { mode: 'Open'|'InviteOnly'|'Closed', invite: { email: string }|null } }>}
 */
export function getSignUpStatus(invite) {
	const query = invite ? `?invite=${encodeURIComponent(invite)}` : '';
	return api.get(`/api/auth/sign-up${query}`);
}

/** Ends the session. */
export function logout() {
	return api.post('/api/auth/logout');
}
