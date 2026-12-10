/**
 * @file BoardDetailPage.jsx
 * @description Route-level page component for the detail view of a single board.
 *
 * Rendered when the user navigates to `/boards/:boardId`. Responsibilities:
 *   1. Read the dynamic `:boardId` URL segment via useParams.
 *   2. Fetch the board metadata (name) via useBoardDetails.
 *   3. Fetch the board's lists and expose list mutations via useLists.
 *   4. Provide the DragDropProvider context for drag-and-drop list reordering.
 *   5. Compose the board header bar and the Lists presenter.
 *
 * Sits in the `pages/` layer — acts as a composition root and delegates all
 * data-fetching and UI to feature-level hooks and components.
 *
 * Route: `/boards/:boardId` (optionally `?card=<id>` to open a card's editor)
 */

import { move } from '@dnd-kit/helpers';
import { DragDropProvider, DragOverlay } from '@dnd-kit/react';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { Box, IconButton, Skeleton, Tooltip, Typography } from '@mui/material';
import { useCallback, useEffect, useRef } from 'react';
/*
 * Imports
 * ───────────────────────────────────────────────────────────────────────────
 * useParams       – React Router hook; extracts dynamic URL segments.
 * useSearchParams – React Router hook; reads/writes `?card=<id>`, the card
 *                   open in the edit dialog.
 * useLists        – Custom hook; fetches lists for a board and exposes
 *                   create/delete/reorder mutations.
 * Lists           – Presentational component; renders list columns and the
 *                   "add new list" form.
 * ListColumnSkeleton – Placeholder columns shown while lists are loading.
 * LoadError       – Shared error banner with a Retry action for failed loads.
 * useBoardDetails – Custom hook; fetches a single board's metadata by ID.
 * Box             – MUI layout wrapper.
 * Skeleton        – MUI placeholder for the board name while it loads.
 * Typography      – MUI text component; renders the board name in the header.
 * IconButton, Tooltip, ArrowBackIcon, RouterLink – the header's "back to
 *                   boards" link; a phone has no other way back to the list.
 * DragDropProvider– @dnd-kit/react context provider; enables drag-and-drop.
 * move            – @dnd-kit/helpers utility; reorders an array given a drag event.
 */
import { Link as RouterLink, useParams, useSearchParams } from 'react-router';
import { AccountMenu } from '../features/auth/index.js';
import { useBoardDetails } from '../features/boards';
import { CardEditDialog, CardPreview, generateRank, useBoardCards } from '../features/cards';
import { ListColumnPreview, ListColumnSkeleton, Lists, useLists } from '../features/lists/';
import LoadError from '../shared/components/LoadError';

/**
 * Translate between dnd-kit's registry ids and the underlying numeric
 * database id.
 *
 * ListColumn and CardItem register with dnd-kit using `list-<id>` /
 * `card-<id>` rather than the bare numeric id, because dnd-kit keeps a
 * single flat, id-keyed registry per DragDropProvider shared by every
 * draggable/droppable regardless of `type` — and List.Id/Card.Id come from
 * independent Postgres identity sequences (separate tables), so an
 * unrelated list and card can easily share the same numeric id. An
 * unprefixed collision silently overwrote one item's registry entry with
 * the other's, detaching its drag-tracking/shift-animation effects (see the
 * comment on ListColumn.jsx's useSortable call for the full story).
 *
 * `move()` (from @dnd-kit/helpers) matches a drag event's source/target
 * against the `.id` field of the plain objects in the array/record it's
 * given, so every call below wraps `lists`/`cardsByList` with the same
 * prefixed id just for the duration of the `move()` call, then unwraps the
 * result back to the raw numeric id before it re-enters React state.
 */
function toListDndId(listId) {
	return `list-${listId}`;
}
function toCardDndId(cardId) {
	return `card-${cardId}`;
}
function fromDndId(dndId) {
	return Number(dndId.slice(dndId.indexOf('-') + 1));
}

/**
 * Resolve a card drag event against a cardsByList record, returning a new
 * record with the dragged card relocated and its `.listId` field kept in
 * sync with whichever list's array it now sits in.
 *
 * Called from two places:
 *   - `onDragOver`, live on every hover frame, but only commits the result
 *     when the card stays within the same list. @dnd-kit/dom's Sortable
 *     animates a card whenever its `index` PROP changes — which only
 *     happens when React itself re-renders with a new array order — so this
 *     live, same-list commit is what actually drives the shift animation
 *     (relying only on the library's own fully-internal collision tracking,
 *     without ever touching React state, turned out NOT to animate
 *     reliably on its own). It deliberately discards cross-list results:
 *     relocating a card into a different list's <Cards> subtree forces an
 *     unmount/remount, which is unsafe to do repeatedly mid-drag — see the
 *     comment in onDragOver below.
 *   - `handleDragEnd`, once, after the drag has ended, which is what
 *     actually finalizes a cross-list move.
 *
 * Always strips the dragged card out of every bucket before reinserting it —
 * rather than assuming it currently lives in exactly one place — so calling
 * this repeatedly across successive hover frames is safe and never produces
 * a duplicate entry on its own.
 *
 * @param {Object<number, Array<Object>>} cardsByList - Current cards keyed by list ID.
 * @param {import('@dnd-kit/react').DragOverEvent|import('@dnd-kit/react').DragEndEvent} event
 * @returns {Object<number, Array<Object>>} The updated record.
 */
function moveCardsByList(cardsByList, event) {
	const cardId = fromDndId(event.operation.source.id);

	/*
	 * move() understands cardsByList's keyed-by-list-ID shape natively (see
	 * useBoardCards.js's state-shape note), so it alone resolves both a
	 * same-list reorder and a cross-list move to a new record. It matches
	 * the event's source/target against each card's `.id` field, so the
	 * cards are temporarily given their dnd-kit registry id (see
	 * toCardDndId's doc comment above) for this call, then translated back
	 * to their real numeric id immediately after.
	 */
	const dndCardsByList = Object.fromEntries(
		Object.entries(cardsByList).map(([listId, cards]) => [
			listId,
			cards.map((card) => ({ ...card, id: toCardDndId(card.id) })),
		])
	);
	const movedDnd = move(dndCardsByList, event);
	let moved =
		movedDnd === dndCardsByList
			? cardsByList
			: Object.fromEntries(
					Object.entries(movedDnd).map(([listId, cards]) => [
						listId,
						cards.map((card) => ({ ...card, id: fromDndId(card.id) })),
					])
				);

	/*
	 * move() only resolves a target it can locate by id among the cards
	 * already rendered in `cardsByList`. ListColumn also registers a plain
	 * useDroppable (`list-<id>-cards`, see ListColumn.jsx's cardDropRef) that
	 * covers the empty space below the last card — and the whole area of an
	 * empty column — so a card can still be dropped there even though no
	 * CardItem exists to collide with. move() doesn't know that id maps to a
	 * list, so it can't resolve it and returns `cardsByList` back unchanged.
	 * When that happens, fall back to reading the destination list straight
	 * off the droppable's own `data.listId` (set in ListColumn.jsx).
	 *
	 * Strips the card out of every bucket first, then appends it to the
	 * resolved destination, instead of assuming it currently lives in
	 * exactly one place — that's what makes this fallback idempotent.
	 */
	if (moved === cardsByList) {
		const targetListId = event.operation.target?.data?.listId;
		const card = Object.values(cardsByList)
			.flat()
			.find((c) => c.id === cardId);

		if (targetListId == null || !card) return cardsByList;

		const withoutCard = Object.fromEntries(
			Object.entries(cardsByList).map(([listId, cards]) => [
				listId,
				cards.filter((c) => c.id !== cardId),
			])
		);

		moved = {
			...withoutCard,
			[targetListId]: [...(withoutCard[targetListId] ?? []), card],
		};
	}

	/*
	 * move() does NOT update the moved card's own `.listId` field when it
	 * crosses lists — the object is relocated into the destination array
	 * as-is. CardItem reads `card.listId` as its sortable `group`, so leaving
	 * it stale would desync the card's group from the list it now visually
	 * sits in for the rest of the drag, not just after drop.
	 */
	const destination = Object.entries(moved).find(([, cards]) =>
		cards.some((card) => card.id === cardId)
	);
	if (!destination) return moved;

	const [listIdKey, cardsInList] = destination;
	const listId = Number(listIdKey);

	return {
		...moved,
		[listId]: cardsInList.map((card) => (card.id === cardId ? { ...card, listId } : card)),
	};
}

/**
 * BoardDetailPage component.
 *
 * Full-page view for an individual board identified by the `:boardId` URL
 * parameter. Renders a board header bar and a horizontally-scrollable row of
 * list columns with drag-and-drop reordering.
 *
 * @component
 * @returns {JSX.Element} The rendered detail page. Loading and error states
 *   are rendered per feature inside it rather than replacing it.
 */
export default function BoardDetailPage() {
	/*
	 * URL Parameter
	 * ─────────────────────────────────────────────────────────────────────
	 * Extract the `boardId` dynamic segment from the current URL.
	 * useParams() always returns strings, so it is converted to a number
	 * before being passed to hooks that expect a numeric ID.
	 */
	const { boardId } = useParams();

	/*
	 * Data Fetching
	 * ─────────────────────────────────────────────────────────────────────
	 * useLists   — fetches all lists for this board; also exposes mutation
	 *              helpers (createNewList, deleteExistingList, updateListOrder,
	 *              renameList).
	 * useBoardDetails — fetches the board record (name, metadata).
	 * Both hooks are keyed on the numeric boardId; they re-fetch automatically
	 * if the ID changes (e.g. navigating between boards).
	 */
	const {
		lists,
		loading: loadingList,
		fetchError: errorList,
		mutationError: listMutationError,
		setMutationError: setListMutationError,
		updateListOrder,
		persistListOrder,
		reload: reloadLists,
		createNewList,
		deleteExistingList,
		renameList,
	} = useLists(Number(boardId));

	const {
		board,
		loading: loadingBoard,
		error: errorBoard,
		reload: reloadBoard,
	} = useBoardDetails(Number(boardId));

	/*
	 * Card Data — Board Level
	 * ──────────────────────────────────────────────────────────────────
	 * useBoardCards owns the cards for EVERY list on this board in one record
	 * keyed by list ID, chosen over each ListColumn fetching its own cards,
	 * because per-column hooks left each column's cards in a private closure that
	 * this drag handler could not read — and a cross-list card move needs both the
	 * source and destination arrays in one place.
	 *
	 * Keyed on boardId rather than the lists array, because the board-scoped
	 * endpoint means the fetch no longer needs to know which list IDs exist. Cards
	 * therefore load in parallel with lists instead of after them, and reordering
	 * lists never triggers a card refetch.
	 */
	const {
		cardsByList,
		loading: loadingCards,
		fetchError: errorCards,
		mutationError: cardMutationError,
		setMutationError: setCardMutationError,
		submitCreateCard,
		submitUpdateCard,
		submitDeleteCard,
		setSubtaskProgress,
		updateCardOrder,
		persistCardPosition,
		rebalanceList,
		reload: reloadCards,
	} = useBoardCards(Number(boardId));

	/*
	 * Card Edit Dialog State
	 * ──────────────────────────────────────────────────────────────────
	 * editingCardId — id of the card currently open in CardEditDialog, or
	 *                 null when the dialog is closed. It lives in the URL as
	 *                 `?card=<id>` rather than in component state, so an open
	 *                 card can be linked to and survives a refresh. Only the
	 *                 id is held there; the live card object is derived below
	 *                 on every render so a background drag or cardsByList
	 *                 update that moves or changes it is always reflected
	 *                 while open.
	 *
	 * Opening and closing replace the current history entry instead of pushing
	 * a new one, so Back still leaves the board rather than stepping through
	 * every card that was opened on it.
	 */
	const [searchParams, setSearchParams] = useSearchParams();
	const cardParam = searchParams.get('card');
	const editingCardId = cardParam == null ? null : Number(cardParam);
	const editingCard =
		editingCardId == null
			? null
			: (Object.values(cardsByList)
					.flat()
					.find((c) => c.id === editingCardId) ?? null);

	const setEditingCardId = useCallback(
		(cardId) => {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					if (cardId == null) next.delete('card');
					else next.set('card', String(cardId));
					return next;
				},
				{ replace: true }
			);
		},
		[setSearchParams]
	);

	/*
	 * Drop `?card=` once the cards have loaded if it doesn't name a card on
	 * this board — a deleted card (here or in another tab, while open), a
	 * stale link, or a malformed id. Waits for the load, since on a refresh
	 * the card isn't in cardsByList yet; and keeps the param after a failed
	 * load, so the cards banner's Retry can still reopen it.
	 */
	useEffect(() => {
		if (editingCardId != null && editingCard == null && !loadingCards && !errorCards) {
			setEditingCardId(null);
		}
	}, [editingCardId, editingCard, loadingCards, errorCards, setEditingCardId]);

	/**
	 * Open the edit dialog for a card. `listId` isn't needed here — the dialog
	 * derives the live card (and its current listId) from cardsByList above.
	 *
	 * @param {number} _listId - Unused; kept to match onDeleteCard's `(listId, ...)` shape.
	 * @param {Object} card    - The card to edit.
	 */
	function handleEditCard(_listId, card) {
		setEditingCardId(card.id);
	}

	/**
	 * Save an in-progress card edit. CardEditDialog now commits each field
	 * independently (title on blur/Enter, priority on select, description and
	 * time estimate via their own reveal-on-edit Save buttons) rather than one
	 * form-level Save, so this no longer closes the dialog — it only closes via
	 * its own close button.
	 *
	 * Reads `editingCard.listId` fresh rather than closing over a stale value,
	 * so a drag that moved the card to another list mid-edit still saves it to
	 * the right bucket.
	 *
	 * `priority` is always merged in ahead of `data`, even when this particular
	 * save didn't touch it: CardUpdateRequest.Priority is a non-nullable enum
	 * with no "omitted" sentinel (see CardUpdateRequest.cs), so the backend
	 * treats it as a full replace on every PUT. The old dialog got away with
	 * always sending all three fields together; now that title/description/
	 * priority/timeEstimate each commit independently, a priority-less payload
	 * would silently reset the card's priority to its Medium default.
	 *
	 * @async
	 * @param {Object} data - The changed field(s), e.g. `{ title }` or `{ description }`.
	 */
	async function handleSaveCardEdit(data) {
		await submitUpdateCard(editingCard.listId, editingCard.id, {
			priority: editingCard.priority,
			...data,
		});
	}

	/**
	 * Keep the open card's "2/5" on the board in step with its checklist.
	 * Skipped when the counts already match, so opening a card doesn't re-render
	 * the board for nothing.
	 *
	 * @param {{ done: number, total: number }} progress
	 */
	function handleSubtaskProgressChange(progress) {
		if (!editingCard) return;
		const current = editingCard.subtaskProgress ?? { done: 0, total: 0 };
		if (current.done === progress.done && current.total === progress.total) return;
		setSubtaskProgress(editingCard.listId, editingCard.id, progress);
	}

	/*
	 * Snapshots of cardsByList/lists taken at the start of each drag, used to
	 * revert onDragOver's live updates if the drag is cancelled (e.g. Escape)
	 * — see handleDragEnd's cancel guard and onDragStart below. Refs rather
	 * than state because writing them must never itself trigger a re-render.
	 *
	 * null whenever no snapshot belongs to the current drag. dnd-kit can report
	 * a cancelled drag end without ever having fired onDragStart (e.g. the
	 * browser cancels a touch pointer right as the drag activates). Restoring
	 * a snapshot in that case would roll the board back to the last drag's
	 * state, or to the empty pre-fetch state on the first drag of the page.
	 */
	const previousCardsByList = useRef(null);
	const previousLists = useRef(null);

	/**
	 * Handle the end of a drag-and-drop operation on the board.
	 *
	 * Called by DragDropProvider's `onDragEnd` event, which fires for both list
	 * column drags (type: 'list') and card drags (type: 'card') since they share
	 * this single provider. Branches on the dragged item's type:
	 *   - 'list' — computes the new list order, updates local state immediately
	 *              for a responsive UI, then persists the new order to the
	 *              backend as an array of list IDs.
	 *   - 'card' — computes the new cardsByList record (same-list reorder or
	 *              cross-list move), re-ranks the dragged card against its new
	 *              neighbors, updates local state immediately for a responsive
	 *              UI, then persists the card's new list + rank to the backend.
	 *
	 * @param {import('@dnd-kit/react').DragEndEvent} event - The dnd-kit drag
	 *   end event containing source/target descriptors and a `canceled` flag.
	 */
	function handleDragEnd(event) {
		const snapshotCards = previousCardsByList.current;
		const snapshotLists = previousLists.current;
		previousCardsByList.current = null;
		previousLists.current = null;

		/*
		 * Guard: drag was cancelled (e.g. user pressed Escape). Only revert to a
		 * snapshot taken for this drag; with none, onDragOver never ran either,
		 * so there's nothing to undo.
		 */
		if (event.canceled) {
			if (snapshotCards) updateCardOrder(snapshotCards);
			if (snapshotLists) updateListOrder(snapshotLists);
			return;
		}

		/* Guard: no valid drop target — dragged outside any droppable zone. */
		if (event.operation.target === null) {
			return;
		}

		/*
		 * Branch on the dragged item's `type`, read from the source descriptor.
		 * DragDropProvider is shared by both list columns (type: 'list') and
		 * individual cards (type: 'card'), so this handler must only run the
		 * list-reorder logic below for list drags.
		 */
		const draggedType = event.operation.source?.type;

		if (draggedType === 'card') {
			const cardId = fromDndId(event.operation.source.id);
			const moved = moveCardsByList(cardsByList, event);

			const destination = Object.entries(moved).find(([, cards]) =>
				cards.some((card) => card.id === cardId)
			);

			/* No bucket contains the dragged card — nothing valid to persist. */
			if (!destination) return;

			const [listIdKey, cardsInList] = destination;
			const listId = Number(listIdKey);
			const index = cardsInList.findIndex((card) => card.id === cardId);

			/*
			 * Rank the card between its new neighbors (undefined at either end of
			 * the list, which generateRank treats as "no bound on that side").
			 */
			const position = generateRank(
				cardsInList[index - 1]?.position,
				cardsInList[index + 1]?.position
			);

			/*
			 * A null position means the gap between the new neighbors is exhausted.
			 * The card keeps its old rank locally until the rebalance response
			 * assigns real ones — its place in the array is what renders the order.
			 */
			const nextCardsByList = {
				...moved,
				[listId]: cardsInList.map((card, i) =>
					i === index ? { ...card, listId, position: position ?? card.position } : card
				),
			};

			/* Update local state immediately for a responsive UI. */
			updateCardOrder(nextCardsByList);

			/*
			 * Persist the card's new list + rank to the backend, or — with no rank
			 * left — re-space the whole list, which persists the move as well.
			 *
			 * Either call rolls back to the pre-drag record if the request fails.
			 * Without a snapshot (see the refs' comment) the current record is the
			 * closest thing to the pre-drop state available.
			 */
			const rollback = snapshotCards ?? cardsByList;
			if (position === null) {
				rebalanceList(
					listId,
					cardsInList.map((card) => card.id),
					rollback
				);
			} else {
				persistCardPosition(cardId, listId, position, rollback);
			}

			return;
		}

		/*
		 * Unlike cards, lists is kept live-in-sync unconditionally by
		 * onDragOver on every hover frame (see its comment — there's no
		 * cross-group complication to gate on for lists), so by the time the
		 * drop completes, lists is already in its final order here.
		 *
		 * Deliberately NOT calling move(lists, event) again: move() re-derives
		 * the shift from the drag event's tracked source.index versus the
		 * array's current position, and re-running it against an
		 * already-settled array (rather than the pre-drag array it expects)
		 * could compute a redundant shift that partially undoes the live
		 * reorder instead of confirming it.
		 */

		/*
		 * Persist the current (already up to date) order to the backend as an
		 * array of IDs, rolling back to the pre-drag order if that fails.
		 */
		persistListOrder(
			lists.map((list) => list.id),
			fromDndId(event.operation.source.id),
			snapshotLists ?? lists
		);
	}

	/**
	 * Render the floating drag preview for whatever is currently being dragged.
	 *
	 * DragOverlay renders this into a dedicated, React-owned node that dnd-kit
	 * targets as its drag feedback instead of the real CardItem/ListColumn
	 * element (see CardPreview.jsx for why that matters: without an overlay,
	 * dnd-kit relocates the real dragged DOM node via the Popover API, which
	 * raced with React's own reconciliation on a cross-list card move and threw
	 * `NotFoundError: Failed to execute 'removeChild'`). `source` is dnd-kit's
	 * Draggable instance for the in-progress drag, not our own card/list object,
	 * so it's looked up by id here.
	 *
	 * @param {import('@dnd-kit/dom').Draggable|null} source - The draggable
	 *   currently being dragged, or null when no drag is in progress.
	 * @returns {JSX.Element|null}
	 */
	function renderDragOverlay(source) {
		if (!source) return null;

		if (source.type === 'card') {
			const cardId = fromDndId(source.id);
			const card = Object.values(cardsByList)
				.flat()
				.find((c) => c.id === cardId);
			if (!card) return null;
			return <CardPreview card={card} />;
		}

		if (source.type === 'list') {
			const listId = fromDndId(source.id);
			const list = lists.find((l) => l.id === listId);
			if (!list) return null;
			return <ListColumnPreview list={list} cards={cardsByList[list.id] ?? []} />;
		}

		return null;
	}

	/*
	 * Render
	 * ─────────────────────────────────────────────────────────────────────
	 * Loading and error states are handled per feature rather than for the
	 * whole page, since the board, its lists and its cards are three
	 * independent requests:
	 *   - Board name  — skeleton in the header while loading; an inline error
	 *                   with Retry if it failed.
	 *   - Lists       — placeholder columns while loading; an error with Retry
	 *                   in place of the columns if it failed.
	 *   - Cards       — per-column placeholders while loading (see Cards.jsx);
	 *                   one banner with Retry above the columns if it failed,
	 *                   since the single board-wide request isn't scoped to any
	 *                   one column.
	 * The page used to swap everything for one spinner or one generic "An
	 * error has occurred." until all three had succeeded.
	 *
	 * Layout structure:
	 *   DragDropProvider              (drag-and-drop context)
	 *     └─ Page canvas Box          (full viewport, dark bg + radial gradient)
	 *          ├─ Board header Bar    (board name, bottom border)
	 *          └─ List columns area   (horizontally scrollable, flex row)
	 *               └─ Lists          (columns + "add new list" form)
	 */
	return (
		<DragDropProvider
			onDragEnd={handleDragEnd}
			onDragStart={() => {
				previousCardsByList.current = cardsByList;
				previousLists.current = lists;
			}}
			onDragOver={(event) => {
				const { source } = event.operation;

				/*
				 * List drags have no cross-group complication the way cards do —
				 * every ListColumn is rendered by this same single Lists.jsx
				 * component, mapping over the one `lists` array, so reordering it
				 * live is just a same-array reindex (no unmount/remount risk).
				 * Safe to commit on every hover frame unconditionally.
				 */
				if (source?.type === 'list') {
					updateListOrder((prev) => {
						/*
						 * Same id-collision concern as moveCardsByList above: move()
						 * matches against each list's `.id` field, so lists are
						 * temporarily given their dnd-kit registry id for this call.
						 */
						const dndLists = prev.map((list) => ({ ...list, id: toListDndId(list.id) }));
						const movedDnd = move(dndLists, event);
						if (movedDnd === dndLists) return prev;
						return movedDnd.map((list) => ({ ...list, id: fromDndId(list.id) }));
					});
					return;
				}

				updateCardOrder((prev) => {
					const cardId = fromDndId(source.id);
					const currentListId = Object.entries(prev).find(([, cards]) =>
						cards.some((card) => card.id === cardId)
					)?.[0];

					const moved = moveCardsByList(prev, event);
					const movedListId = Object.entries(moved).find(([, cards]) =>
						cards.some((card) => card.id === cardId)
					)?.[0];

					/*
					 * Only commit this live update when the card is still in the list
					 * it started in. A cross-list move relocates the card out of one
					 * ListColumn's <Cards> subtree and into another's — React can't
					 * reconcile that by key the way it can a same-list reindex; it has
					 * to unmount the CardItem and mount a new one. Doing that on every
					 * hover frame, while dnd-kit's own drag registration for that exact
					 * DOM node is still active, left a stale "ghost" card behind. Same-
					 * list reorders stay within the same <Cards> instance, so those are
					 * safe to apply live — and it's specifically this state update,
					 * causing React to reindex the card, that drives the shift
					 * animation (see moveCardsByList's doc comment). Cross-list moves
					 * are instead finalized once, in handleDragEnd, after the drag has
					 * already ended.
					 */
					if (movedListId !== currentListId) return prev;

					return moved;
				});
			}}
		>
			{/*
			 * Page canvas — full-viewport dark background with a subtle violet
			 * radial gradient in the top-right corner.
			 */}
			<Box
				sx={{
					/*
					 * 100dvh, not 100vh: on a phone 100vh is the height with the
					 * address bar hidden, so the bottom of every column would sit
					 * under the browser's own toolbar. The 100vh line is the fallback
					 * for browsers without dynamic viewport units.
					 */
					height: '100vh',
					'@supports (height: 100dvh)': { height: '100dvh' },
					bgcolor: 'background.default',
					backgroundImage:
						'radial-gradient(ellipse at 85% 20%, rgba(109,40,217,0.35) 0%, transparent 55%)',
					color: 'text.primary',
					display: 'flex',
					flexDirection: 'column',
				}}
			>
				{/*
				 * Board header bar — displays the board name with a subtle
				 * bottom border that separates it from the list columns area.
				 */}
				<Box
					component="header"
					sx={(theme) => ({
						bgcolor: 'background.default',
						px: { xs: 1, sm: 3 },
						py: 1.5,
						display: 'flex',
						alignItems: 'center',
						gap: { xs: 0.5, sm: 1 },
						borderBottom: `1px solid ${theme.palette.badge.bg}`,
					})}
				>
					<Tooltip title="All boards">
						<IconButton
							component={RouterLink}
							to="/boards"
							aria-label="Back to boards"
							size="small"
							sx={{ color: 'text.secondary', ml: { sm: -1 } }}
						>
							<ArrowBackIcon />
						</IconButton>
					</Tooltip>
					{loadingBoard ? (
						<Skeleton aria-label="Loading board…" width={200} sx={{ fontSize: '1.25rem' }} />
					) : errorBoard ? (
						<LoadError
							title="Couldn't load this board"
							message={errorBoard}
							onRetry={reloadBoard}
							sx={{ py: 0 }}
						/>
					) : (
						<Typography
							component="h1"
							sx={{
								fontWeight: 700,
								color: 'text.primary',
								fontSize: { xs: '1.0625rem', sm: '1.25rem' },
								minWidth: 0,
								/* One line on every screen; the full name is in the title attribute. */
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap',
							}}
							title={board.name}
						>
							{board.name}
						</Typography>
					)}
					{/* Pushed to the right edge of the header bar. */}
					<Box sx={{ ml: 'auto', pl: { xs: 1, sm: 2 }, flexShrink: 0 }}>
						<AccountMenu />
					</Box>
				</Box>

				{/*
				 * List columns area — horizontally scrollable flex container.
				 * Fills the remaining viewport height below the header bar and
				 * passes create/delete handlers down to Lists.
				 */}
				<Box
					sx={{
						px: { xs: 1.5, sm: 3 },
						py: 2,
						flex: 1,
						minHeight: 0,
						overflowY: 'hidden',
						overflowX: 'auto',
						display: 'flex',
						flexDirection: 'column',
					}}
				>
					{/*
					 * Card load failure — one banner for the whole board. Only
					 * shown once the lists themselves are on screen; otherwise the
					 * lists' own error or placeholders already cover this area.
					 */}
					{errorCards && !loadingList && !errorList && (
						<LoadError
							title="Couldn't load cards"
							message={errorCards}
							onRetry={reloadCards}
							sx={{ mb: 2, maxWidth: 600 }}
						/>
					)}

					{loadingList ? (
						<Box aria-label="Loading lists…" sx={{ display: 'flex', flexGrow: 1, minHeight: 0 }}>
							{[0, 1, 2].map((i) => (
								<ListColumnSkeleton key={i} />
							))}
						</Box>
					) : errorList ? (
						<LoadError
							title="Couldn't load lists"
							message={errorList}
							onRetry={reloadLists}
							sx={{ maxWidth: 600 }}
						/>
					) : (
						<Lists
							lists={lists}
							createNewList={createNewList}
							deleteExistingList={deleteExistingList}
							renameList={renameList}
							cardsByList={cardsByList}
							cardsLoading={loadingCards}
							cardsError={errorCards}
							onCreateCard={submitCreateCard}
							onDeleteCard={submitDeleteCard}
							onEditCard={handleEditCard}
							cardMutationError={cardMutationError}
							onDismissCardMutationError={() => setCardMutationError(null)}
							listMutationError={listMutationError}
							onDismissListMutationError={() => setListMutationError(null)}
						/>
					)}
				</Box>
			</Box>
			<DragOverlay>{renderDragOverlay}</DragOverlay>
			<CardEditDialog
				open={editingCard != null}
				card={editingCard}
				onClose={() => setEditingCardId(null)}
				onSave={handleSaveCardEdit}
				onSubtaskProgressChange={handleSubtaskProgressChange}
			/>
		</DragDropProvider>
	);
}
