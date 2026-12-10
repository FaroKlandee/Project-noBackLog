/**
 * @fileoverview Subtask service — HTTP operations for the /api/subtasks resource.
 *
 * Thin async wrappers around the shared `api` client (shared/api/api.js). Each
 * returns the parsed JSON response (`{ success, data }`) and lets errors
 * propagate to the calling hook.
 *
 * Consumed by the `useCardSubtasks` hook (features/subtasks/hooks/useCardSubtasks.js).
 */

import api from '../../../shared/api/api';

/**
 * Fetch one card's subtasks, in the order they were added.
 *
 * Calls `GET /api/subtasks?cardId=<cardId>`.
 *
 * @param {number} cardId
 * @returns {Promise<Object>} `{ data: Subtask[] }`
 */
async function getSubtasksByCard(cardId) {
	return await api.get(`/api/subtasks?cardId=${cardId}`);
}

/**
 * Add a subtask to the end of a card's list. It starts not done.
 *
 * Calls `POST /api/subtasks`.
 *
 * @param {number} cardId
 * @param {string} title
 * @returns {Promise<Object>} `{ data: Subtask }`
 */
async function createSubtask(cardId, title) {
	return await api.post('/api/subtasks', { cardId, title });
}

/**
 * Rename and/or tick a subtask. Fields left out are unchanged.
 *
 * Calls `PUT /api/subtasks/:id`.
 *
 * @param {number} id
 * @param {{ title?: string, isDone?: boolean }} fields
 * @returns {Promise<Object>} `{ data: Subtask }`
 */
async function updateSubtask(id, fields) {
	return await api.put(`/api/subtasks/${id}`, fields);
}

/**
 * Delete a subtask.
 *
 * Calls `DELETE /api/subtasks/:id`.
 *
 * @param {number} id
 * @returns {Promise<Object>} `{ success, message }`
 */
async function deleteSubtask(id) {
	return await api.delete(`/api/subtasks/${id}`);
}

/**
 * Put a card's subtasks in a new order.
 *
 * Calls `PATCH /api/cards/:cardId/subtasks/reorder` with every one of the
 * card's subtask IDs in their new order (409 if the list is stale).
 *
 * @param {number} cardId
 * @param {number[]} orderedIds
 * @returns {Promise<Object>} `{ data: Subtask[] }`, in the new order.
 */
async function reorderSubtasks(cardId, orderedIds) {
	return await api.patch(`/api/cards/${cardId}/subtasks/reorder`, orderedIds);
}

export { createSubtask, deleteSubtask, getSubtasksByCard, reorderSubtasks, updateSubtask };
