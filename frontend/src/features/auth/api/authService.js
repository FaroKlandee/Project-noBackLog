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

/** Creates an account and signs it in. */
export function register(email, password) {
	return api.post('/api/auth/register', { email, password });
}

/** Ends the session. */
export function logout() {
	return api.post('/api/auth/logout');
}
