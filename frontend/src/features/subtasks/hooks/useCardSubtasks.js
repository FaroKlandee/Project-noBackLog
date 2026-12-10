/**
 * @fileoverview useCardSubtasks — one card's checklist.
 *
 * Fetches a card's subtasks whenever `cardId` changes and exposes add /
 * toggle / rename / remove / reorder. Adding, renaming and removing wait for
 * the server (like useCardTimeLogs) and rethrow on failure so the section can
 * show the error. Ticking and reordering are optimistic, because a checkbox or
 * a drop should answer at once: the change shows immediately and is put back
 * if the server refuses.
 *
 * Consumed by SubtaskSection (features/subtasks/components/SubtaskSection.jsx).
 */

import { useEffect, useState } from 'react';

import {
	createSubtask,
	deleteSubtask,
	getSubtasksByCard,
	reorderSubtasks,
	updateSubtask,
} from '../api/subtaskService';

/**
 * @param {number|null} cardId - The card to load, or null (nothing is fetched).
 * @returns {{
 *   subtasks: Object[],
 *   isLoading: boolean,
 *   isLoaded: boolean,
 *   error: string|null,
 *   progress: { done: number, total: number },
 *   add: (title: string) => Promise<void>,
 *   toggle: (id: number) => Promise<void>,
 *   rename: (id: number, title: string) => Promise<void>,
 *   remove: (id: number) => Promise<void>,
 *   reorder: (orderedIds: number[]) => Promise<void>,
 * }}
 *   isLoaded — true once this card's subtasks have arrived, so a caller can
 *              tell "no subtasks" from "not fetched yet".
 */
export function useCardSubtasks(cardId) {
	const [subtasks, setSubtasks] = useState([]);
	const [isLoading, setIsLoading] = useState(false);
	const [isLoaded, setIsLoaded] = useState(false);
	const [error, setError] = useState(null);

	/*
	 * Reload whenever a different card opens. The `ignore` flag drops a slow
	 * response for a previous card so it can't overwrite the current one.
	 */
	useEffect(() => {
		if (cardId == null) return;
		let ignore = false;

		setSubtasks([]);
		setError(null);
		setIsLoaded(false);
		setIsLoading(true);

		getSubtasksByCard(cardId)
			.then((response) => {
				if (ignore) return;
				setSubtasks(response.data);
				setIsLoaded(true);
			})
			.catch((err) => {
				if (!ignore) setError(err.message);
			})
			.finally(() => {
				if (!ignore) setIsLoading(false);
			});

		return () => {
			ignore = true;
		};
	}, [cardId]);

	const progress = {
		done: subtasks.filter((subtask) => subtask.isDone).length,
		total: subtasks.length,
	};

	function replace(id, next) {
		setSubtasks((prev) => prev.map((subtask) => (subtask.id === id ? next : subtask)));
	}

	async function add(title) {
		const response = await createSubtask(cardId, title);
		setSubtasks((prev) => [...prev, response.data]);
	}

	async function toggle(id) {
		const current = subtasks.find((subtask) => subtask.id === id);
		if (!current) return;
		const isDone = !current.isDone;
		replace(id, { ...current, isDone });
		try {
			const response = await updateSubtask(id, { isDone });
			replace(id, response.data);
		} catch (err) {
			replace(id, current);
			throw err;
		}
	}

	async function rename(id, title) {
		const response = await updateSubtask(id, { title });
		replace(id, response.data);
	}

	async function remove(id) {
		await deleteSubtask(id);
		setSubtasks((prev) => prev.filter((subtask) => subtask.id !== id));
	}

	async function reorder(orderedIds) {
		const previous = subtasks;
		const byId = new Map(subtasks.map((subtask) => [subtask.id, subtask]));
		setSubtasks(orderedIds.map((id) => byId.get(id)).filter(Boolean));
		try {
			const response = await reorderSubtasks(cardId, orderedIds);
			setSubtasks(response.data);
		} catch (err) {
			setSubtasks(previous);
			throw err;
		}
	}

	return { subtasks, isLoading, isLoaded, error, progress, add, toggle, rename, remove, reorder };
}
