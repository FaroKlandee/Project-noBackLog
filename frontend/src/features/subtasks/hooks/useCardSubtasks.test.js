/**
 * @fileoverview Tests for the `useCardSubtasks` hook, against an MSW stand-in
 * for the backend (see src/test/server.js).
 *
 * Adding, renaming and removing wait for the server and rethrow on failure.
 * Ticking is optimistic: it shows at once and is put back if the save fails.
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiUrl } from '../../../test/apiUrl';
import { server } from '../../../test/server';
import { useCardSubtasks } from './useCardSubtasks';

const CARD_ID = 5;

function subtask(id, title, isDone = false) {
	return { id, cardId: CARD_ID, title, isDone, position: id };
}

function serverError(status = 500, statusText = 'Internal Server Error') {
	return new HttpResponse(null, { status, statusText });
}

/** Serve the card's subtasks and return the hook once they've loaded. */
async function loadWith(subtasks) {
	server.use(http.get(apiUrl('/api/subtasks'), () => HttpResponse.json({ data: subtasks })));
	const hook = renderHook(() => useCardSubtasks(CARD_ID));
	await waitFor(() => expect(hook.result.current.isLoaded).toBe(true));
	return hook;
}

describe('useCardSubtasks', () => {
	it('loads the card’s subtasks and counts the done ones', async () => {
		let requestedCardId;
		server.use(
			http.get(apiUrl('/api/subtasks'), ({ request }) => {
				requestedCardId = new URL(request.url).searchParams.get('cardId');
				return HttpResponse.json({ data: [subtask(1, 'A', true), subtask(2, 'B')] });
			})
		);

		const { result } = renderHook(() => useCardSubtasks(CARD_ID));
		expect(result.current.isLoading).toBe(true);
		expect(result.current.isLoaded).toBe(false);

		await waitFor(() => expect(result.current.isLoaded).toBe(true));
		expect(requestedCardId).toBe(String(CARD_ID));
		expect(result.current.subtasks.map((s) => s.title)).toEqual(['A', 'B']);
		expect(result.current.progress).toEqual({ done: 1, total: 2 });
		expect(result.current.isLoading).toBe(false);
	});

	it('reports a load failure and stays not loaded', async () => {
		server.use(http.get(apiUrl('/api/subtasks'), () => serverError()));

		const { result } = renderHook(() => useCardSubtasks(CARD_ID));

		await waitFor(() => expect(result.current.error).toBe('HTTP error: 500 Internal Server Error'));
		expect(result.current.isLoaded).toBe(false);
	});

	it('fetches nothing without a card', () => {
		const { result } = renderHook(() => useCardSubtasks(null));

		expect(result.current.isLoading).toBe(false);
		expect(result.current.subtasks).toEqual([]);
	});

	it('adds a subtask at the end', async () => {
		const { result } = await loadWith([subtask(1, 'A')]);
		let body;
		server.use(
			http.post(apiUrl('/api/subtasks'), async ({ request }) => {
				body = await request.json();
				return HttpResponse.json({ data: subtask(2, 'B') }, { status: 201 });
			})
		);

		await act(() => result.current.add('B'));

		expect(body).toEqual({ cardId: CARD_ID, title: 'B' });
		expect(result.current.subtasks.map((s) => s.title)).toEqual(['A', 'B']);
		expect(result.current.progress).toEqual({ done: 0, total: 2 });
	});

	it('rethrows a failed add and adds nothing', async () => {
		const { result } = await loadWith([]);
		server.use(http.post(apiUrl('/api/subtasks'), () => serverError()));

		await act(() => expect(result.current.add('B')).rejects.toThrow('500'));

		expect(result.current.subtasks).toEqual([]);
	});

	it('ticks a subtask at once, then keeps the server’s copy', async () => {
		const { result } = await loadWith([subtask(1, 'A')]);
		let release;
		let body;
		server.use(
			http.put(apiUrl('/api/subtasks/1'), async ({ request }) => {
				body = await request.json();
				await new Promise((resolve) => {
					release = resolve;
				});
				return HttpResponse.json({ data: subtask(1, 'A', true) });
			})
		);

		let pending;
		act(() => {
			pending = result.current.toggle(1);
		});
		expect(result.current.subtasks[0].isDone).toBe(true);
		expect(result.current.progress).toEqual({ done: 1, total: 1 });

		await waitFor(() => expect(release).toBeDefined());
		release();
		await act(() => pending);
		expect(body).toEqual({ isDone: true });
		expect(result.current.subtasks[0].isDone).toBe(true);
	});

	it('puts a tick back and rethrows when the save fails', async () => {
		const { result } = await loadWith([subtask(1, 'A', true)]);
		server.use(http.put(apiUrl('/api/subtasks/1'), () => serverError()));

		await act(() => expect(result.current.toggle(1)).rejects.toThrow('500'));

		expect(result.current.subtasks[0].isDone).toBe(true);
	});

	it('renames a subtask', async () => {
		const { result } = await loadWith([subtask(1, 'Draft')]);
		let body;
		server.use(
			http.put(apiUrl('/api/subtasks/1'), async ({ request }) => {
				body = await request.json();
				return HttpResponse.json({ data: subtask(1, 'Final') });
			})
		);

		await act(() => result.current.rename(1, 'Final'));

		expect(body).toEqual({ title: 'Final' });
		expect(result.current.subtasks[0].title).toBe('Final');
	});

	it('removes a subtask, and keeps it when the delete fails', async () => {
		const { result } = await loadWith([subtask(1, 'A'), subtask(2, 'B')]);
		server.use(http.delete(apiUrl('/api/subtasks/1'), () => HttpResponse.json({ success: true })));

		await act(() => result.current.remove(1));
		expect(result.current.subtasks.map((s) => s.title)).toEqual(['B']);

		server.use(http.delete(apiUrl('/api/subtasks/2'), () => serverError()));
		await act(() => expect(result.current.remove(2)).rejects.toThrow('500'));
		expect(result.current.subtasks.map((s) => s.title)).toEqual(['B']);
	});

	it('shows a new order at once, then keeps the server’s copy', async () => {
		const { result } = await loadWith([subtask(1, 'A'), subtask(2, 'B'), subtask(3, 'C')]);
		let release;
		let body;
		server.use(
			http.patch(apiUrl(`/api/cards/${CARD_ID}/subtasks/reorder`), async ({ request }) => {
				body = await request.json();
				await new Promise((resolve) => {
					release = resolve;
				});
				return HttpResponse.json({ data: [subtask(3, 'C'), subtask(1, 'A'), subtask(2, 'B')] });
			})
		);

		let pending;
		act(() => {
			pending = result.current.reorder([3, 1, 2]);
		});
		expect(result.current.subtasks.map((s) => s.title)).toEqual(['C', 'A', 'B']);

		await waitFor(() => expect(release).toBeDefined());
		release();
		await act(() => pending);
		expect(body).toEqual([3, 1, 2]);
		expect(result.current.subtasks.map((s) => s.title)).toEqual(['C', 'A', 'B']);
	});

	it('puts the old order back and rethrows when a reorder fails', async () => {
		const { result } = await loadWith([subtask(1, 'A'), subtask(2, 'B')]);
		server.use(
			http.patch(apiUrl(`/api/cards/${CARD_ID}/subtasks/reorder`), () =>
				serverError(409, 'Conflict')
			)
		);

		await act(() => expect(result.current.reorder([2, 1])).rejects.toThrow('409'));

		expect(result.current.subtasks.map((s) => s.title)).toEqual(['A', 'B']);
	});
});
