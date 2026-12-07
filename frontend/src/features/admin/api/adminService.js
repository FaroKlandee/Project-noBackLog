/**
 * @fileoverview Service functions for /api/admin: the app-wide time-tracking
 * limits and the Admin role. Every route answers 403 for a signed-in user who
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
 * @returns {Promise<{ data: { id: string, email: string, isAdmin: boolean }[] }>}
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
