/**
 * @fileoverview Tests for `SubtaskSection` and `SubtaskProgress`, against an
 * MSW stand-in for the backend (see src/test/server.js).
 *
 * jsdom has no layout, so dnd-kit can't run a real drag here (the Playwright
 * spec e2e/subtask-drag.spec.js does). As in the BoardDetailPage tests, the
 * real DragDropProvider renders but its handlers are captured, and drags are
 * played by calling them with events shaped like dnd-kit's.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { apiUrl } from '../../../test/apiUrl';
import { renderWithTheme } from '../../../test/render';
import { server } from '../../../test/server';
import SubtaskProgress, { percentDone } from './SubtaskProgress';
import SubtaskSection from './SubtaskSection';

const CARD_ID = 5;

const dnd = vi.hoisted(() => ({ handlers: null }));

vi.mock('@dnd-kit/react', async (importOriginal) => {
	const actual = await importOriginal();
	return {
		...actual,
		DragDropProvider: (props) => {
			dnd.handlers = props;
			return <actual.DragDropProvider {...props} />;
		},
	};
});

function fire(name, event) {
	act(() => dnd.handlers[name](event));
}

/** Titles in the order shown. */
function shownOrder() {
	return screen
		.getAllByRole('checkbox')
		.map((box) => box.getAttribute('aria-label').replace('Done: ', ''));
}

/** Hover subtask 1 over subtask 2, projected into index 1 the way dnd-kit reports it. */
function dragFirstOverSecond() {
	fire('onDragStart');
	fire('onDragOver', { operation: { source: { id: 1, index: 1 }, target: { id: 2 } } });
}

const drop = { canceled: false, operation: { source: { id: 1 }, target: { id: 2 } } };

function subtask(id, title, isDone = false) {
	return { id, cardId: CARD_ID, title, isDone, position: id };
}

function serverError(status = 500, statusText = 'Internal Server Error') {
	return new HttpResponse(null, { status, statusText });
}

/** Serve the card's subtasks, render the section and wait for them. */
async function renderSection(subtasks, onProgressChange = vi.fn()) {
	server.use(http.get(apiUrl('/api/subtasks'), () => HttpResponse.json({ data: subtasks })));
	const view = renderWithTheme(
		<SubtaskSection cardId={CARD_ID} onProgressChange={onProgressChange} />
	);
	await screen.findByRole('textbox', { name: 'New subtask' });
	return { ...view, onProgressChange };
}

describe('SubtaskProgress', () => {
	it('shows the count, the bar and the percentage', () => {
		renderWithTheme(<SubtaskProgress done={2} total={5} />);

		expect(screen.getByText('2/5')).toBeInTheDocument();
		expect(screen.getByText('40%')).toBeInTheDocument();
		const bar = screen.getByRole('progressbar', { name: 'Subtasks: 2 of 5 done' });
		expect(bar).toHaveAttribute('aria-valuenow', '40');
	});

	it('draws one rectangle per subtask, filled from the left for each one done', () => {
		renderWithTheme(<SubtaskProgress done={2} total={5} />);

		const segments = [...screen.getByRole('progressbar').children];
		expect(segments.map((s) => s.dataset.filled)).toEqual([
			'true',
			'true',
			'false',
			'false',
			'false',
		]);
	});

	it('rounds to a whole percent and treats no subtasks as 0%', () => {
		expect(percentDone(1, 3)).toBe(33);
		expect(percentDone(2, 3)).toBe(67);
		expect(percentDone(0, 0)).toBe(0);
	});
});

describe('SubtaskSection', () => {
	it('lists the subtasks with their progress and reports it', async () => {
		const { onProgressChange } = await renderSection([
			subtask(1, 'Draft', true),
			subtask(2, 'Review'),
		]);

		expect(screen.getByRole('checkbox', { name: 'Done: Draft' })).toBeChecked();
		expect(screen.getByRole('checkbox', { name: 'Done: Review' })).not.toBeChecked();
		expect(screen.getByText('1/2')).toBeInTheDocument();
		expect(screen.getByText('50%')).toBeInTheDocument();
		expect(onProgressChange).toHaveBeenLastCalledWith({ done: 1, total: 2 });
	});

	it('says when there are none, and reports 0 of 0 once loaded', async () => {
		const { onProgressChange } = await renderSection([]);

		expect(screen.getByText('No subtasks yet.')).toBeInTheDocument();
		expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
		expect(onProgressChange).toHaveBeenCalledExactlyOnceWith({ done: 0, total: 0 });
	});

	it('does not report progress before the subtasks have loaded', async () => {
		server.use(http.get(apiUrl('/api/subtasks'), () => serverError()));
		const onProgressChange = vi.fn();

		renderWithTheme(<SubtaskSection cardId={CARD_ID} onProgressChange={onProgressChange} />);

		expect(await screen.findByRole('alert')).toHaveTextContent('500');
		expect(onProgressChange).not.toHaveBeenCalled();
	});

	it('ticks a subtask and reports the new progress', async () => {
		const { user, onProgressChange } = await renderSection([subtask(1, 'Draft')]);
		server.use(
			http.put(apiUrl('/api/subtasks/1'), () =>
				HttpResponse.json({ data: subtask(1, 'Draft', true) })
			)
		);

		await user.click(screen.getByRole('checkbox', { name: 'Done: Draft' }));

		expect(screen.getByRole('checkbox', { name: 'Done: Draft' })).toBeChecked();
		expect(onProgressChange).toHaveBeenLastCalledWith({ done: 1, total: 1 });
		expect(screen.getByText('100%')).toBeInTheDocument();
	});

	it('puts the tick back and shows the error when the save fails', async () => {
		const { user } = await renderSection([subtask(1, 'Draft')]);
		server.use(http.put(apiUrl('/api/subtasks/1'), () => serverError()));

		await user.click(screen.getByRole('checkbox', { name: 'Done: Draft' }));

		expect(await screen.findByRole('alert')).toHaveTextContent('500');
		expect(screen.getByRole('checkbox', { name: 'Done: Draft' })).not.toBeChecked();
	});

	it('adds a subtask with Enter and keeps the field ready for the next', async () => {
		const { user, onProgressChange } = await renderSection([]);
		let body;
		server.use(
			http.post(apiUrl('/api/subtasks'), async ({ request }) => {
				body = await request.json();
				return HttpResponse.json({ data: subtask(7, 'Write tests') }, { status: 201 });
			})
		);

		const field = screen.getByRole('textbox', { name: 'New subtask' });
		await user.type(field, '  Write tests  ');
		expect(screen.getByText('Enter to add, Esc to clear')).toBeInTheDocument();
		await user.keyboard('{Enter}');

		expect(await screen.findByRole('checkbox', { name: 'Done: Write tests' })).not.toBeChecked();
		expect(body).toEqual({ cardId: CARD_ID, title: 'Write tests' });
		expect(field).toHaveValue('');
		expect(field).toHaveFocus();
		expect(onProgressChange).toHaveBeenLastCalledWith({ done: 0, total: 1 });
	});

	/* jsdom has no layout, so the cap is read from the styles and the scroll from a stubbed height. */
	it('scrolls a long list inside the section and shows a newly added subtask', async () => {
		const many = Array.from({ length: 10 }, (_, i) => subtask(i + 1, `Step ${i + 1}`));
		const { user } = await renderSection(many);
		server.use(
			http.post(apiUrl('/api/subtasks'), () =>
				HttpResponse.json({ data: subtask(11, 'Step 11') }, { status: 201 })
			)
		);

		const list = screen.getByRole('region', { name: 'Subtask list' });
		expect(getComputedStyle(list).maxHeight).toBe('240px');
		expect(getComputedStyle(list).overflowY).toBe('auto');
		/* The add field sits outside the scrolling list, so it stays in view. */
		expect(list).not.toContainElement(screen.getByRole('textbox', { name: 'New subtask' }));

		let scrollTop = 0;
		Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 440 });
		Object.defineProperty(list, 'scrollTop', {
			configurable: true,
			get: () => scrollTop,
			set: (value) => {
				scrollTop = value;
			},
		});

		await user.type(screen.getByRole('textbox', { name: 'New subtask' }), 'Step 11{Enter}');

		await screen.findByRole('checkbox', { name: 'Done: Step 11' });
		expect(scrollTop).toBe(440);
	});

	it('ignores a blank new subtask', async () => {
		const { user } = await renderSection([]);

		await user.type(screen.getByRole('textbox', { name: 'New subtask' }), '   {Enter}');

		expect(screen.getByText('No subtasks yet.')).toBeInTheDocument();
	});

	it('keeps the typed title and shows the error when adding fails', async () => {
		const { user } = await renderSection([]);
		server.use(http.post(apiUrl('/api/subtasks'), () => serverError()));

		const field = screen.getByRole('textbox', { name: 'New subtask' });
		await user.type(field, 'Write tests{Enter}');

		expect(await screen.findByRole('alert')).toHaveTextContent('500');
		expect(field).toHaveValue('Write tests');
	});

	/* Escape inside the section must not bubble to the dialog, which closes on it. */
	it('clears a typed title with Escape without letting the key through', async () => {
		const outer = vi.fn();
		server.use(http.get(apiUrl('/api/subtasks'), () => HttpResponse.json({ data: [] })));
		const { user } = renderWithTheme(
			<div onKeyDown={(e) => e.key === 'Escape' && outer()}>
				<SubtaskSection cardId={CARD_ID} />
			</div>
		);
		const field = await screen.findByRole('textbox', { name: 'New subtask' });

		await user.type(field, 'Oops{Escape}');
		expect(field).toHaveValue('');
		expect(outer).not.toHaveBeenCalled();

		/* On an empty field Escape goes through, so the dialog can close. */
		await user.keyboard('{Escape}');
		expect(outer).toHaveBeenCalledOnce();
	});

	it('renames a subtask with Enter', async () => {
		const { user } = await renderSection([subtask(1, 'Draft')]);
		let body;
		server.use(
			http.put(apiUrl('/api/subtasks/1'), async ({ request }) => {
				body = await request.json();
				return HttpResponse.json({ data: subtask(1, 'Final draft') });
			})
		);

		await user.click(screen.getByRole('button', { name: 'Rename subtask: Draft' }));
		const input = screen.getByRole('textbox', { name: 'Subtask title' });
		expect(input).toHaveFocus();
		await user.clear(input);
		await user.type(input, 'Final draft{Enter}');

		expect(
			await screen.findByRole('button', { name: 'Rename subtask: Final draft' })
		).toBeInTheDocument();
		expect(body).toEqual({ title: 'Final draft' });
	});

	it('saves a rename when the field loses focus, but only once', async () => {
		const { user } = await renderSection([subtask(1, 'Draft')]);
		const save = vi.fn(() => HttpResponse.json({ data: subtask(1, 'Draft v2') }));
		server.use(http.put(apiUrl('/api/subtasks/1'), save));

		await user.click(screen.getByRole('button', { name: 'Rename subtask: Draft' }));
		await user.type(screen.getByRole('textbox', { name: 'Subtask title' }), ' v2');
		await user.click(screen.getByRole('textbox', { name: 'New subtask' }));

		expect(
			await screen.findByRole('button', { name: 'Rename subtask: Draft v2' })
		).toBeInTheDocument();
		expect(save).toHaveBeenCalledOnce();
	});

	it('cancels a rename with Escape without letting the key through', async () => {
		const outer = vi.fn();
		const save = vi.fn();
		server.use(
			http.get(apiUrl('/api/subtasks'), () => HttpResponse.json({ data: [subtask(1, 'Draft')] })),
			http.put(apiUrl('/api/subtasks/1'), save)
		);
		const { user } = renderWithTheme(
			<div onKeyDown={(e) => e.key === 'Escape' && outer()}>
				<SubtaskSection cardId={CARD_ID} />
			</div>
		);

		await user.click(await screen.findByRole('button', { name: 'Rename subtask: Draft' }));
		await user.type(screen.getByRole('textbox', { name: 'Subtask title' }), ' changed{Escape}');

		expect(screen.getByRole('button', { name: 'Rename subtask: Draft' })).toBeInTheDocument();
		expect(outer).not.toHaveBeenCalled();
		expect(save).not.toHaveBeenCalled();
	});

	it('does not save an emptied or unchanged title', async () => {
		const { user } = await renderSection([subtask(1, 'Draft')]);
		const save = vi.fn();
		server.use(http.put(apiUrl('/api/subtasks/1'), save));

		await user.click(screen.getByRole('button', { name: 'Rename subtask: Draft' }));
		await user.clear(screen.getByRole('textbox', { name: 'Subtask title' }));
		await user.keyboard('{Enter}');
		await user.click(screen.getByRole('button', { name: 'Rename subtask: Draft' }));
		await user.keyboard('{Enter}');

		expect(screen.getByRole('button', { name: 'Rename subtask: Draft' })).toBeInTheDocument();
		expect(save).not.toHaveBeenCalled();
	});

	it('deletes a subtask and reports the new progress', async () => {
		const { user, onProgressChange } = await renderSection([
			subtask(1, 'Draft', true),
			subtask(2, 'Review'),
		]);
		server.use(http.delete(apiUrl('/api/subtasks/1'), () => HttpResponse.json({ success: true })));

		await user.click(screen.getByRole('button', { name: 'Delete subtask: Draft' }));

		await waitFor(() =>
			expect(screen.queryByRole('checkbox', { name: 'Done: Draft' })).not.toBeInTheDocument()
		);
		expect(onProgressChange).toHaveBeenLastCalledWith({ done: 0, total: 1 });
	});

	describe('reordering by drag', () => {
		const THREE = [subtask(1, 'A'), subtask(2, 'B'), subtask(3, 'C')];

		it('gives each subtask a grip to drag it by', async () => {
			await renderSection(THREE);

			/* dnd-kit adds its attributes in an effect after the first render. */
			await waitFor(() =>
				expect(screen.getByRole('button', { name: 'Reorder subtask: A' })).toHaveAttribute(
					'aria-roledescription',
					'draggable'
				)
			);
		});

		it('moves a subtask live while hovering, then saves the order on drop', async () => {
			await renderSection(THREE);
			let body;
			server.use(
				http.patch(apiUrl(`/api/cards/${CARD_ID}/subtasks/reorder`), async ({ request }) => {
					body = await request.json();
					return HttpResponse.json({ data: [subtask(2, 'B'), subtask(1, 'A'), subtask(3, 'C')] });
				})
			);

			dragFirstOverSecond();
			expect(shownOrder()).toEqual(['B', 'A', 'C']);
			fire('onDragEnd', drop);

			await waitFor(() => expect(body).toEqual([2, 1, 3]));
			expect(shownOrder()).toEqual(['B', 'A', 'C']);
		});

		it('puts the order back and shows the error when the save fails', async () => {
			await renderSection(THREE);
			server.use(http.patch(apiUrl(`/api/cards/${CARD_ID}/subtasks/reorder`), () => serverError()));

			dragFirstOverSecond();
			fire('onDragEnd', drop);

			expect(await screen.findByRole('alert')).toHaveTextContent('500');
			expect(shownOrder()).toEqual(['A', 'B', 'C']);
		});

		/* No reorder handler is declared, so any request would fail the test. */
		it('puts the order back without saving when the drag is cancelled', async () => {
			await renderSection(THREE);

			dragFirstOverSecond();
			fire('onDragEnd', { ...drop, canceled: true });

			expect(shownOrder()).toEqual(['A', 'B', 'C']);
		});

		it('saves nothing when a subtask is dropped where it started', async () => {
			await renderSection(THREE);

			fire('onDragStart');
			fire('onDragEnd', drop);

			expect(shownOrder()).toEqual(['A', 'B', 'C']);
		});

		/*
		 * dnd-kit's keyboard sensor cancels on Escape in a capture listener and
		 * marks the key handled; that Escape must not reach the dialog.
		 */
		it('keeps a handled Escape from reaching the dialog, but lets others through', async () => {
			const outer = vi.fn();
			server.use(http.get(apiUrl('/api/subtasks'), () => HttpResponse.json({ data: THREE })));
			renderWithTheme(
				<div onKeyDown={(e) => e.key === 'Escape' && outer()}>
					<SubtaskSection cardId={CARD_ID} />
				</div>
			);
			const grip = await screen.findByRole('button', { name: 'Reorder subtask: A' });

			const handled = new KeyboardEvent('keydown', {
				key: 'Escape',
				bubbles: true,
				cancelable: true,
			});
			handled.preventDefault();
			fireEvent(grip, handled);
			expect(outer).not.toHaveBeenCalled();

			fireEvent.keyDown(grip, { key: 'Escape' });
			expect(outer).toHaveBeenCalledOnce();
		});
	});

	it('keeps a subtask and shows the error when deleting fails', async () => {
		const { user } = await renderSection([subtask(1, 'Draft')]);
		server.use(http.delete(apiUrl('/api/subtasks/1'), () => serverError()));

		await user.click(screen.getByRole('button', { name: 'Delete subtask: Draft' }));

		const alert = await screen.findByRole('alert');
		expect(within(alert).getByText(/500/)).toBeInTheDocument();
		expect(screen.getByRole('checkbox', { name: 'Done: Draft' })).toBeInTheDocument();
	});
});
