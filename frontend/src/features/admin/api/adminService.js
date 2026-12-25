/**
 * @fileoverview Service functions for /api/admin: the app-wide time-tracking
 * limits, sign-up, accounts and the Admin role. Every route answers 403 for a signed-in user who
 * isn't an admin.
 *
 * Reading the limits isn't here: any signed-in user reads them through
 * `getTimeLogSettings` (features/timeLogs), and so does the settings page.
 */

import api from '../../../shared/api/api';

/**
 * Saves the time-tracking limits for every user.
 *
 * @param {{ maxEntriesPerCard: number, maxRunningTimers: number }} limits
 * @returns {Promise<{ data: { maxEntriesPerCard: number, maxRunningTimers: number } }>}
 */
export function updateTimeTrackingSettings(limits) {
	return api.put('/api/admin/settings/time-tracking', limits);
}

/**
 * Every account, sorted by email.
 *
 * @returns {Promise<{ data: { id: string, email: string, isAdmin: boolean, boardCount: number }[] }>}
 */
export function getUsers() {
	return api.get('/api/admin/users');
}

/**
 * Grants (`true`) or revokes (`false`) the Admin role. Revoking the last
 * admin is refused with a 409.
 *
 * @param {string} userId
 * @param {boolean} isAdmin
 * @returns {Promise<{ data: { id: string, email: string, isAdmin: boolean } }>}
 */
export function setAdmin(userId, isAdmin) {
	return api.put(`/api/admin/users/${encodeURIComponent(userId)}/admin`, { isAdmin });
}

/**
 * Removes someone's account and all their boards. Can't be undone. Your own
 * account is refused with a 409 (see `deleteAccount` in features/auth).
 *
 * @param {string} userId
 */
export function deleteUser(userId) {
	return api.delete(`/api/admin/users/${encodeURIComponent(userId)}`);
}

/**
 * The saved sign-up mode ('Open' until an admin saves one).
 *
 * @returns {Promise<{ data: { mode: 'Open'|'InviteOnly'|'Closed' } }>}
 */
export function getSignUpSettings() {
	return api.get('/api/admin/settings/sign-up');
}

/**
 * Saves who can create an account. Existing accounts are unaffected.
 *
 * @param {'Open'|'InviteOnly'|'Closed'} mode
 * @returns {Promise<{ data: { mode: 'Open'|'InviteOnly'|'Closed' } }>}
 */
export function updateSignUpSettings(mode) {
	return api.put('/api/admin/settings/sign-up', { mode });
}

/**
 * Pending invites (unused and unexpired), newest first. Tokens are never listed.
 *
 * @returns {Promise<{ data: { id: number, email: string, createdAt: string, expiresAt: string }[] }>}
 */
export function getInvites() {
	return api.get('/api/admin/invites');
}

/**
 * Makes a single-use invite for one email, replacing any pending one for it.
 * The response is the only time the token is available. Refused with a 409
 * when an account already has the email.
 *
 * @param {string} email
 * @returns {Promise<{ data: { id: number, email: string, createdAt: string, expiresAt: string, token: string } }>}
 */
export function createInvite(email) {
	return api.post('/api/admin/invites', { email });
}

/**
 * Revokes a pending invite, so its link stops working.
 *
 * @param {number} id
 */
export function revokeInvite(id) {
	return api.delete(`/api/admin/invites/${id}`);
}
