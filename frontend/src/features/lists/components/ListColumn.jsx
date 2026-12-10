/**
 * @file ListColumn.jsx
 * @description Presentational component for a single Kanban-style list column.
 *
 * Sits between Lists.jsx (row presenter) and Cards.jsx (card list presenter).
 * Receives its cards slice and every card mutation handler as props — it does
 * NOT fetch card data itself. Card state is owned board-wide by useBoardCards
 * in BoardDetailPage, so that a card can be moved between two columns from a
 * single drag handler that can see both lists' cards at once.
 *
 * Still owns its own local interaction state, consistent with the convention
 * used by Lists.jsx and CardItem.jsx (data comes from an owner via props; local
 * interaction state lives with the component that owns the interaction):
 *   - The useSortable drag-and-drop registration for column reordering.
 *   - The MoreVert options menu (currently: Delete list).
 *   - The inline add-card form with title input, priority selector, and
 *     keyboard shortcuts (Shift+Enter to submit; L/M/H to set priority).
 *
 * Card loading and fetch-error states are owned board-wide by useBoardCards,
 * which loads every list's cards in one pass. This column only reflects them:
 * it passes them on to Cards (placeholders / "unavailable" text) and hides the
 * card count and add-card button until the cards have loaded — creating a card
 * against an unloaded list would rank it without knowing the existing ranks.
 * The Retry banner for a failed load is rendered once by BoardDetailPage.
 *
 * Hierarchy:
 *   Lists           (src/features/lists/components/Lists.jsx)
 *     └─ ListColumn              ← YOU ARE HERE
 *          └─ Cards  (src/features/cards/components/Cards.jsx)
 */

/*
 * Imports
 * ───────────────────────────────────────────────────────────────────────────
 * Cards — card list presenter, imported from the cards feature barrel so this
 *         file never reaches into the cards feature's internal folder structure.
 */
import { CARD_TITLE_MAX_LENGTH, Cards, DEFAULT_PRIORITY, PRIORITIES } from '../../cards';
import { LIST_NAME_MAX_LENGTH } from '../constants';

import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/Delete';
/*
 * Icons
 */
import MoreVertIcon from '@mui/icons-material/MoreVert';

/*
 * React
 * ───────────────────────────────────────────────────────────────────────────
 * useOptimistic — seeds a locally-displayed title from `list.name` and shows
 *                 the in-progress rename immediately, reverting on its own to
 *                 whatever `list.name` actually is once the rename transition
 *                 settles (the new name on success, since renameList updates
 *                 it before the transition resolves; the old name on failure,
 *                 since a failed renameList never touches `list.name`).
 * useTransition — setOptimisticName must be called inside a transition; this
 *                 is the manual (non-form-action) way to open one.
 */
import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';

import { KeyboardSensor, PointerActivationConstraints, PointerSensor } from '@dnd-kit/dom';
import { SortableKeyboardPlugin } from '@dnd-kit/dom/sortable';
import { isInteractiveElement } from '@dnd-kit/dom/utilities';
/*
 * @dnd-kit/react/sortable
 * ───────────────────────────────────────────────────────────────────────────
 * useSortable — makes this column both draggable and a drop target.
 *               Requires the item's unique `id` and its current `index` in
 *               the lists array. Returns a `ref` that must be attached to
 *               the column's root DOM element.
 * SortableKeyboardPlugin — see the `plugins` option on the useSortable call
 *               below for why this is passed explicitly instead of using
 *               dnd-kit's default plugin set.
 * PointerSensor, KeyboardSensor, PointerActivationConstraints,
 * isInteractiveElement — see LIST_DRAG_SENSORS below.
 */
import { useSortable } from '@dnd-kit/react/sortable';

import { CollisionPriority } from '@dnd-kit/abstract';
/*
 * @dnd-kit/react / @dnd-kit/abstract
 * ───────────────────────────────────────────────────────────────────────────
 * useDroppable      — registers a plain (non-sortable) drop target. Used here
 *                      so the card area itself accepts a card drop even when
 *                      it contains no CardItems for the drag to collide with.
 * CollisionPriority — see the `cardDropRef` useDroppable call below for why
 *                      this needs to be explicitly set to `Low`.
 */
import { useDroppable } from '@dnd-kit/react';

/*
 * MUI components
 * ───────────────────────────────────────────────────────────────────────────
 * Alert            — dismissable banner for a scoped card mutation error.
 * Typography       — column header text.
 * Box              — generic layout wrapper for the column surface.
 * IconButton       — trigger buttons for add-card and the options menu.
 * Menu, MenuItem   — floating options menu (Delete list).
 * Stack            — horizontal row layout for the column header.
 * TextField        — card title input inside the add-card form.
 * Select, FormControl — priority dropdown inside the add-card form.
 */
import {
	Alert,
	Box,
	FormControl,
	IconButton,
	Menu,
	MenuItem,
	Select,
	Stack,
	TextField,
	Typography,
} from '@mui/material';

/*
 * Column Drag Sensors
 * ───────────────────────────────────────────────────────────────────────────
 * dnd-kit's default mouse rule starts a drag after 5px of movement OR after
 * holding still for 200ms, whichever comes first. The hold rule meant a slow
 * click on the title turned into a drag instead of opening the rename field,
 * so for mouse/pen a column only starts dragging once the pointer has actually
 * moved. A still press-and-release is always a click.
 *
 * Touch keeps dnd-kit's own default (hold 250ms, 5px tolerance) so a swipe
 * still scrolls the board instead of grabbing a column.
 *
 * preventActivation reimplements dnd-kit's default (a press on an interactive
 * element such as the rename TextField or a header button never starts a
 * drag, so dragging in the TextField selects text) and adds one rule: a press
 * that starts on a card never drags the column. A card has its own sensor and
 * takes the press itself (see CardItem.jsx), but a press it turns down, such as
 * one on its options button, would otherwise fall through to this column's
 * sensor and drag the whole list instead.
 *
 * KeyboardSensor has to be listed again because a draggable's own `sensors`
 * replace the provider's defaults rather than adding to them.
 *
 * Defined at module scope so useSortable gets the same array on every render.
 */
const LIST_DRAG_SENSORS = [
	PointerSensor.configure({
		activationConstraints(event) {
			if (event.pointerType === 'touch') {
				return [new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })];
			}
			return [new PointerActivationConstraints.Distance({ value: 5 })];
		},
		preventActivation(event, source) {
			const { target } = event;
			if (target === source.element || !(target instanceof Element)) return false;
			if (target.closest('[data-card-item]')) return true;
			return isInteractiveElement(target);
		},
	}),
	KeyboardSensor,
];

/**
 * ListColumn component.
 *
 * Renders one Kanban list column: header, card list, and inline add-card form.
 * Registers itself as a sortable drag-and-drop item for column reordering, and
 * delegates all card and list mutations upward via callback props.
 *
 * @component
 * @param {Object}        props
 * @param {Object}        props.list                    - The list object for this column.
 * @param {number}        props.list.id                 - Unique identifier; used as the
 *                                                        sortable key and passed to
 *                                                        mutation handlers.
 * @param {string}        props.list.name               - Display name in the column header.
 * @param {number}        props.index                   - Zero-based position in the lists
 *                                                        array; required by useSortable to
 *                                                        compute the correct drop target.
 * @param {Array<Object>} [props.cards=[]]              - This column's cards, sliced from
 *                                                        the board-level record by the
 *                                                        parent. Defaults to an empty array
 *                                                        so a newly created list renders
 *                                                        before its cards have been fetched.
 * @param {Function}      props.deleteExistingList      - Async callback invoked with this
 *                                                        list's ID when the user confirms
 *                                                        list deletion.
 * @param {Function}      props.renameList              - Async callback invoked as
 *                                                        `(listId, name)` when the user
 *                                                        commits an edit to the list title.
 * @param {Function}      props.onCreateCard            - Async callback invoked as
 *                                                        `(listId, data)` to create a card;
 *                                                        resolves to whether it was created.
 * @param {Function}      props.onDeleteCard            - Async callback invoked as
 *                                                        `(listId, cardId)` to delete a card.
 * @param {Function}      props.onEditCard              - Callback invoked as
 *                                                        `(listId, card)` when a card in
 *                                                        this column is opened for editing.
 * @param {string|null}   [props.mutationError]         - Card mutation error message already
 *                                                        scoped to this column by the parent,
 *                                                        or null when there is none.
 * @param {Function}      [props.onDismissMutationError] - Callback to clear the mutation error.
 * @param {string|null}   [props.listError]             - Rename/delete error for this list,
 *                                                        already scoped by the parent, or
 *                                                        null when there is none.
 * @param {Function}      [props.onDismissListError]    - Callback to clear the list error.
 * @returns {JSX.Element} The rendered column.
 */
export default function ListColumn({
	list,
	index,
	cards = [],
	cardsLoading = false,
	cardsError = null,
	deleteExistingList,
	renameList,
	onCreateCard,
	onDeleteCard,
	onEditCard,
	mutationError,
	onDismissMutationError,
	listError,
	onDismissListError,
}) {
	/*
	 * Whether this column's cards are loaded and usable. Gates the card count
	 * badge and the add-card controls (see the file header).
	 */
	const cardsReady = !cardsLoading && !cardsError;

	/*
	 * Options Menu State
	 * ─────────────────────────────────────────────────────────────────────
	 * anchorEl — the DOM element the MUI Menu anchors to (the MoreVert button).
	 *            null means the menu is closed; a DOM node means it is open.
	 * open     — derived boolean for the Menu's `open` prop.
	 */
	const [anchorEl, setAnchorEl] = useState(null);
	const open = anchorEl !== null;

	const handleClick = (event) => setAnchorEl(event.currentTarget); // open the menu
	const handleClose = () => setAnchorEl(null); // close the menu

	/*
	 * Drag-and-Drop Registration
	 * ─────────────────────────────────────────────────────────────────────
	 * useSortable registers this column as a sortable item. The returned `ref`
	 * must be attached to the column's root DOM element so dnd-kit can track
	 * its position and compute drop targets.
	 *
	 * `type: 'list'` tags this draggable/droppable with a discriminator so the
	 * board-level `onDragEnd` handler (BoardDetailPage.jsx) can distinguish a
	 * list-reorder drag from a card-reorder drag, since both share the same
	 * DragDropProvider context.
	 *
	 * `accept: 'list'` is required, not just descriptive — without it this
	 * column's Sortable instance defaults to accepting every draggable,
	 * including cards. Since the column's `ref` spans the whole card list
	 * (cards render inside it), an unrestricted column would let a dragged
	 * card collide with the column itself, causing dnd-kit's optimistic
	 * sorting plugin to reposition the *list* instead of a card underneath
	 * it. Restricting `accept` to 'list' ensures only other list columns can
	 * ever be a valid drop target for this column, so a card drag can never
	 * be misidentified as a list-reorder collision.
	 *
	 * `plugins: [SortableKeyboardPlugin]` — omits dnd-kit's default
	 * `OptimisticSortingPlugin`, which normally reorders siblings live by
	 * directly mutating the DOM (element.insertAdjacentElement) the moment it
	 * detects a collision, entirely independent of React. BoardDetailPage's
	 * onDragOver already reorders `lists` in React state on every hover frame
	 * (unconditionally, unlike cards — see its comment), and that state
	 * change is what drives the shift animation, via useSortable's own
	 * index-prop-sync effect — so OptimisticSortingPlugin's direct DOM
	 * manipulation isn't needed here and was fighting with React over the
	 * same DOM nodes: the two disagreeing about the column's actual DOM
	 * position was what left a drop's real reorder rendered-but-unpainted
	 * until a second drag forced things back in sync. Cards don't hit this
	 * because their onDragOver only commits for same-list moves, so the two
	 * mechanisms rarely both fire for the same drag.
	 *
	 * `id: `list-${list.id}`` — prefixed rather than the bare numeric
	 * `list.id`. dnd-kit keeps ONE flat registry Map per DragDropProvider,
	 * shared by every draggable/droppable regardless of `type`, keyed purely
	 * by this id. `List.Id` and `Card.Id` come from independent Postgres
	 * identity sequences (separate tables — see backend-dotnet/Migrations),
	 * so an unrelated card can easily share a list's numeric id (both `2`,
	 * say). Whichever registers second silently overwrites the other's
	 * registry entry (and runs its cleanup), detaching that list's
	 * drag-tracking/shift-animation effects while its React state stays
	 * otherwise fine — so the reorder still computed and persisted to the
	 * backend, but the column never visibly moved. Only ever surfaced once a
	 * board had cards, since an id collision is only possible once cards are
	 * registered too. See CardItem.jsx's matching `card-${card.id}` prefix
	 * and BoardDetailPage.jsx's `toListDndId`/`fromDndId` helpers, which
	 * translate back to the raw numeric id around every `move()` call.
	 */
	const { ref, isDragSource } = useSortable({
		id: `list-${list.id}`,
		index,
		type: 'list',
		accept: 'list',
		plugins: [SortableKeyboardPlugin],
		sensors: LIST_DRAG_SENSORS,
	});

	/*
	 * Card Drop Zone Registration
	 * ─────────────────────────────────────────────────────────────────────
	 * useDroppable registers the card area as its own drop target, separate
	 * from the column's `ref` above (which only accepts type: 'list'). Without
	 * this, an empty column has no CardItem for a dragged card to collide
	 * with — useSortable's collision area is only as large as its rendered
	 * items — so a card dragged over an empty list would have nowhere to
	 * land. Giving the card area itself a droppable makes it a valid target
	 * regardless of how many cards it currently holds.
	 *
	 * The ref goes on the column's visible surface (the inner Box in the render
	 * below), not just a wrapper around <Cards>. A wrapper is only as tall as
	 * its content — in an empty column that's the one "No cards yet" line — so
	 * a card hovered anywhere lower down in the column had nothing to collide
	 * with and the drop was ignored. The surface spans the full column height.
	 *
	 * `collisionPriority: CollisionPriority.Low` — dnd-kit resolves overlapping
	 * collisions by priority first (highest wins), and an explicit
	 * collisionPriority on a droppable overrides its naturally-computed one.
	 * CardItems never set collisionPriority, so they keep their natural
	 * (higher) priority. Setting Low here — rather than leaving it unset, or
	 * raising it — means this zone only wins the collision in the gaps a
	 * CardItem doesn't cover: the empty space in a populated column, or the
	 * whole area in an empty one. A card hovered directly over another card
	 * still collides with that CardItem first. This is dnd-kit's documented
	 * pattern for nested sortable lists with droppable empty-state containers.
	 */
	const { ref: cardDropRef } = useDroppable({
		id: `list-${list.id}-cards`,
		type: 'card',
		accept: 'card',
		collisionPriority: CollisionPriority.Low,
		data: { listId: list.id },
	});

	/*
	 * Title Rename State
	 * ─────────────────────────────────────────────────────────────────────
	 * isEditingTitle — toggles the header between the static Typography and
	 *                  an inline TextField, Trello-style.
	 * titleDraft     — controlled value for the title TextField while editing.
	 *                  Seeded from list.name on entering edit mode rather than
	 *                  bound directly to it, so typing doesn't get clobbered by
	 *                  the optimistic re-render triggered by a previous commit.
	 * optimisticName — the name to actually render. Mirrors list.name until a
	 *                  rename is submitted, at which point it shows the
	 *                  in-flight new name immediately; see the useOptimistic
	 *                  import comment above for how/why it reverts on its own.
	 */
	const [isEditingTitle, setIsEditingTitle] = useState(false);
	const [titleDraft, setTitleDraft] = useState(list.name);
	const [optimisticName, setOptimisticName] = useOptimistic(list.name);
	const [, startRenameTransition] = useTransition();

	/*
	 * restoreTitleFocus — set when an edit ends from the keyboard (Enter /
	 * Escape), so focus goes back to the title rather than being lost to
	 * <body> when the field unmounts. Blur-to-commit leaves it unset, since
	 * the user has already moved focus elsewhere. Mirrors CardEditDialog.
	 */
	const listTitleRef = useRef(null);
	const restoreTitleFocus = useRef(false);

	useEffect(() => {
		if (!isEditingTitle && restoreTitleFocus.current) {
			restoreTitleFocus.current = false;
			listTitleRef.current?.focus();
		}
	}, [isEditingTitle]);

	/**
	 * Enter title edit mode, seeding the draft from the current (optimistic)
	 * name so a rename that's still settling doesn't get overwritten.
	 */
	function handleTitleClick() {
		setTitleDraft(optimisticName);
		setIsEditingTitle(true);
	}

	/**
	 * Commit the title edit: leaves edit mode, then — if the trimmed draft is
	 * non-empty and actually different — kicks off the optimistic rename.
	 * A blank or unchanged draft is silently discarded rather than sent to
	 * the server.
	 */
	function commitTitleEdit() {
		setIsEditingTitle(false);
		const trimmed = titleDraft.trim();
		if (trimmed === '' || trimmed === optimisticName) return;
		startRenameTransition(async () => {
			setOptimisticName(trimmed);
			await renameList(list.id, trimmed);
		});
	}

	/**
	 * Handle keyboard shortcuts inside the title TextField.
	 *
	 * - Enter  — commit the edit directly. (We can't just blur() here: MUI
	 *            TextField forwards onKeyDown to its root FormControl <div>, so
	 *            e.currentTarget is that non-focusable div and .blur() is a
	 *            no-op — which is why Enter did nothing. commitTitleEdit leaves
	 *            edit mode, so the field then unmounts and its onBlur fires too;
	 *            that second commitTitleEdit no-ops on the unchanged-value check.)
	 * - Escape — discard the draft and leave edit mode without renaming. Resets
	 *            titleDraft back to optimisticName first so that if the browser
	 *            also fires a blur while the field unmounts, commitTitleEdit's
	 *            unchanged-value check silently no-ops instead of re-committing
	 *            the discarded draft.
	 *
	 * @param {React.KeyboardEvent} e - The keydown event from the title field.
	 */
	function handleTitleKeyDown(e) {
		if (e.key === 'Enter') {
			e.preventDefault();
			restoreTitleFocus.current = true;
			commitTitleEdit();
		}
		if (e.key === 'Escape') {
			e.preventDefault();
			restoreTitleFocus.current = true;
			setTitleDraft(optimisticName);
			setIsEditingTitle(false);
		}
	}

	/**
	 * Open the title editor from the keyboard: Enter or Space on the focused
	 * title, matching a native button. preventDefault stops Space scrolling
	 * the column. The column's KeyboardSensor doesn't pick these keys up as
	 * a drag start, because it only activates on the column element itself.
	 *
	 * @param {React.KeyboardEvent} e - The keydown event from the title.
	 */
	function handleTitleButtonKeyDown(e) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			handleTitleClick();
		}
	}

	/*
	 * Add-Card Form State
	 * ─────────────────────────────────────────────────────────────────────
	 * isAddingCard   — toggles the inline add-card form visibility.
	 * newCardTitle   — controlled value for the card title text field.
	 * newCardPriority — controlled value for the priority dropdown.
	 * isSubmitting   — true while the createCard API call is in-flight;
	 *                  marks the Add button busy (aria-disabled), and
	 *                  handleCreateCard ignores a second submit meanwhile.
	 * titleRef       — ref to the title TextField so focus can be restored
	 *                  after a successful card creation.
	 * addButtonRef   — ref to the Add button, which takes focus once a
	 *                  priority is chosen from the dropdown.
	 * openFormButtonRef — ref to the header's "Add card" button, which takes
	 *                  focus back when Escape cancels the form.
	 */
	const [isAddingCard, setIsAddingCard] = useState(false);
	const [newCardTitle, setNewCardTitle] = useState('');
	const [newCardPriority, setNewCardPriority] = useState(DEFAULT_PRIORITY);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const titleRef = useRef(null);
	const addButtonRef = useRef(null);
	const openFormButtonRef = useRef(null);

	/*
	 * Add-Card Form Handlers
	 * ─────────────────────────────────────────────────────────────────────
	 */

	/**
	 * Submit the new card via the parent's create handler, reset the title
	 * field, and restore focus to the title input so the user can immediately
	 * add another card. Guards against empty titles, and against a second
	 * submit while one is in flight (isSubmitting marks the button busy). On
	 * failure the typed title and priority are kept so the card can be retried
	 * (the error itself shows in the column's banner).
	 *
	 * @async
	 */
	async function handleCreateCard() {
		const trimmedTitle = newCardTitle.trim();
		if (trimmedTitle === '' || isSubmitting) return;
		setIsSubmitting(true);
		try {
			if (!(await onCreateCard(list.id, { title: trimmedTitle, priority: newCardPriority })))
				return;
			setNewCardTitle('');
			setNewCardPriority(DEFAULT_PRIORITY);
			titleRef.current?.focus();
		} finally {
			setIsSubmitting(false);
		}
	}

	/**
	 * Move focus on to the Add button once a priority is chosen from the
	 * dropdown, so a keyboard user can create a card with Enter alone:
	 * Enter in the title → Enter to open and pick a priority → Enter on Add.
	 *
	 * MUI calls onClose with the event that closed the menu. Choosing an option
	 * (Enter on it, or a click) arrives as a click on the option; Escape and a
	 * click on the backdrop do not, and leave focus on the dropdown. The menu
	 * hands focus back to the dropdown as it closes, so the move waits a tick.
	 *
	 * @param {React.SyntheticEvent} e - The event that closed the menu.
	 */
	function handlePriorityClose(e) {
		if (!e?.currentTarget?.closest?.('[role="option"]')) return;
		setTimeout(() => addButtonRef.current?.focus());
	}

	/**
	 * Cancel the add-card form and reset all form state.
	 */
	function handleCancelCard() {
		setNewCardTitle('');
		setNewCardPriority(DEFAULT_PRIORITY);
		setIsAddingCard(false);
	}

	/**
	 * Handle keyboard shortcuts within the add-card form container.
	 *
	 * - Shift+Enter  — submit the form (works from anywhere in the form).
	 * - Escape       — cancel the form and hand focus back to the header's
	 *                  "Add card" button, so it isn't lost when the form
	 *                  unmounts. Not while the priority menu is open: its
	 *                  keydowns bubble here through the React tree (the menu
	 *                  is a portal), and there Escape only closes the menu.
	 * - L / M / H    — set priority to Low / Medium / High when the title
	 *                  field is NOT focused (prevents interfering with typing).
	 *
	 * @param {React.KeyboardEvent} e - The keydown event bubbled from the form.
	 */
	function handleFormKeyDown(e) {
		if (e.key === 'Enter' && e.shiftKey) {
			e.preventDefault();
			handleCreateCard();
			return;
		}
		if (e.key === 'Escape') {
			if (e.target.closest?.('[role="listbox"]')) return;
			e.preventDefault();
			handleCancelCard();
			openFormButtonRef.current?.focus();
			return;
		}
		if (e.target === titleRef.current) return;
		if (e.key === 'l' || e.key === 'L') {
			e.preventDefault();
			setNewCardPriority('Low');
		}
		if (e.key === 'm' || e.key === 'M') {
			e.preventDefault();
			setNewCardPriority('Medium');
		}
		if (e.key === 'h' || e.key === 'H') {
			e.preventDefault();
			setNewCardPriority('High');
		}
	}

	/**
	 * Delegate card deletion upward, tagging it with this column's list ID so
	 * the board-level owner knows which bucket to remove the card from.
	 *
	 * @async
	 * @param {number} cardId - ID of the card to delete.
	 */
	async function handleDeleteCard(cardId) {
		await onDeleteCard(list.id, cardId);
	}

	/**
	 * Delegate opening a card for editing upward, tagging it with this
	 * column's list ID to match handleDeleteCard's shape.
	 *
	 * @param {Object} card - The card to edit.
	 */
	function handleEditCard(card) {
		onEditCard(list.id, card);
	}

	/**
	 * Delegate list deletion to the parent-supplied deleteExistingList callback.
	 *
	 * @async
	 * @param {number} listId - ID of the list to delete.
	 */
	async function handleDeleteList(listId) {
		await deleteExistingList(listId);
	}

	/*
	 * Render
	 * ─────────────────────────────────────────────────────────────────────
	 * No loading or fetch-error branches here — card loading and fetch errors
	 * are board-level states owned by useBoardCards and surfaced once by
	 * BoardDetailPage, rather than per column.
	 *
	 * Column structure:
	 *   Box (outer — ref/hit-area for dnd-kit, inter-column gap as padding)
	 *     └─ Box (inner — visual column surface: bg, border, radius; card drop zone)
	 *          └─ Box (content wrapper — hidden via visibility while isDragSource,
	 *                   same placeholder treatment as CardItem.jsx)
	 *               ├─ Stack (column header row)
	 *               │    ├─ Typography (list name)
	 *               │    ├─ Badge span (card count)
	 *               │    ├─ IconButton (add card)
	 *               │    ├─ IconButton (options menu trigger)
	 *               │    └─ Menu > MenuItem (Delete list)
	 *               ├─ Alert (list rename/delete error banner, shown conditionally)
	 *               ├─ Alert (scoped card mutation error banner, shown conditionally)
	 *               ├─ Cards (card list presenter)
	 *               └─ Box (add-card form, shown conditionally when isAddingCard is true)
	 *
	 * The outer/inner split mirrors CardItem.jsx's fix for the same class of
	 * bug: dnd-kit's collision detection only ever considers an element's own
	 * getBoundingClientRect(), which excludes margin AND a flex `gap` on the
	 * parent, but includes padding. Lists.jsx used to space columns apart with
	 * `gap: 2` on the row — space that belonged to no ListColumn's hit area —
	 * so a drag hovering exactly in that gap had nothing valid to collide
	 * with. `pr` on this outer box keeps that same visual spacing but inside
	 * the ref'd element's own rect, so collision (and the shift animation
	 * that depends on it) resolves consistently to a column.
	 *
	 * While this column `isDragSource` (it's the one currently being dragged),
	 * the inner surface switches to a hollow, dashed-border "drop indicator" —
	 * mirroring CardItem.jsx's treatment — instead of its normal appearance.
	 * The floating clone the user is actually dragging is rendered separately
	 * by DragOverlay/ListColumnPreview (BoardDetailPage.jsx); this real DOM
	 * node just needs to mark where it'll land, and keeps tracking that live
	 * position via the same shift-animation mechanism as every other column.
	 * The content wrapper hides everything as a unit via `visibility` (not
	 * `display: none`) so it keeps occupying the same width/height instead of
	 * collapsing, which is what keeps the placeholder the same size as the
	 * real column.
	 */
	return (
		<Box
			ref={ref}
			component="section"
			aria-label={optimisticName}
			sx={{ flexGrow: 0, flexShrink: 0, height: '100%', pr: 2 }}
		>
			<Box
				ref={cardDropRef}
				sx={(theme) => ({
					width: 280,
					bgcolor: isDragSource ? 'transparent' : theme.palette.background.surface,
					border: isDragSource
						? `1px dashed ${theme.palette.divider}`
						: `1px solid ${theme.palette.divider}`,
					borderRadius: '12px',
					p: 1.5,
					height: '100%',
					overflowY: isDragSource ? 'hidden' : 'auto',
					overflowX: 'hidden',
				})}
			>
				<Box sx={{ visibility: isDragSource ? 'hidden' : 'visible' }}>
					{/* Column header row — list name, card count badge, add and options buttons. */}
					<Stack direction="row" alignItems="center" sx={{ mb: 1, gap: 0.5 }}>
						{/*
						 * List title — Typography by default; clicking it swaps in a
						 * TextField for a Trello-style inline rename. Enter/blur commits,
						 * Escape discards (see handleTitleKeyDown/commitTitleEdit above).
						 *
						 * The Typography is role="button" with a tabIndex rather than a
						 * real <button> (unlike CardEditDialog's title): LIST_DRAG_SENSORS'
						 * preventActivation skips pointer drags that start on a <button>,
						 * and the title is part of the column's grab area.
						 */}
						{isEditingTitle ? (
							<TextField
								autoFocus
								value={titleDraft}
								onChange={(e) => setTitleDraft(e.target.value)}
								onKeyDown={handleTitleKeyDown}
								onBlur={commitTitleEdit}
								onFocus={(e) => e.currentTarget.select()}
								size="small"
								fullWidth
								sx={{ flexGrow: 1 }}
								slotProps={{
									htmlInput: { maxLength: LIST_NAME_MAX_LENGTH, 'aria-label': 'List name' },
									input: { sx: { fontSize: '0.95rem', fontWeight: 700 } },
								}}
							/>
						) : (
							<Typography
								ref={listTitleRef}
								// biome-ignore lint/a11y/useSemanticElements: a real <button> would block list drags that start on the title — see the comment above.
								role="button"
								tabIndex={0}
								aria-label={`Rename list ${optimisticName}`}
								onClick={handleTitleClick}
								onKeyDown={handleTitleButtonKeyDown}
								sx={{
									fontWeight: 700,
									color: 'text.primary',
									fontSize: '0.95rem',
									flexGrow: 1,
									cursor: 'pointer',
									borderRadius: 1,
									px: 0.5,
									mx: -0.5,
									'&:hover': { bgcolor: 'action.hover' },
									'&:focus-visible': {
										outline: '2px solid',
										outlineColor: 'primary.main',
									},
								}}
							>
								{optimisticName}
							</Typography>
						)}

						{/* Card count badge — pill showing total cards in this column. */}
						{cardsReady && (
							<Box
								component="span"
								sx={(theme) => ({
									ml: 1,
									px: 1,
									py: 0.25,
									bgcolor: theme.palette.badge.bg,
									borderRadius: '999px',
									fontSize: '0.75rem',
									color: theme.palette.badge.text,
								})}
							>
								{cards.length}
							</Box>
						)}

						{/* Add card button — opens the inline add-card form. */}
						{cardsReady && (
							<IconButton
								size="small"
								aria-label="Add card"
								ref={openFormButtonRef}
								onClick={() => setIsAddingCard(true)}
								sx={{ color: 'secondary.main', p: 0.5 }}
							>
								<AddIcon fontSize="small" />
							</IconButton>
						)}

						{/* Options menu trigger — opens the MoreVert dropdown. */}
						<IconButton
							size="small"
							aria-label="List options"
							onClick={handleClick}
							sx={{ color: 'secondary.main', p: 0.5 }}
						>
							<MoreVertIcon fontSize="small" />
						</IconButton>

						{/* Options menu — currently contains only the Delete list action. */}
						<Menu open={open} onClose={handleClose} anchorEl={anchorEl}>
							<MenuItem
								onClick={() => {
									handleClose();
									handleDeleteList(list.id);
								}}
								sx={{ color: 'error.main', gap: 1 }}
							>
								<DeleteIcon fontSize="small" /> Delete list
							</MenuItem>
						</Menu>
					</Stack>

					{/*
					 * List error banner — shown when renaming or deleting THIS list failed.
					 * A failed rename has already reverted the title on its own (see
					 * the useOptimistic import comment), so this is the only sign of it.
					 */}
					{listError && (
						<Alert severity="error" onClose={onDismissListError} sx={{ mb: 1, fontSize: '0.8rem' }}>
							{listError}
						</Alert>
					)}

					{/*
					 * Mutation error banner — shown when a card create/delete originating
					 * from THIS column failed. The parent scopes the board-level mutation
					 * error down to a plain message for the matching list, so this
					 * component never needs to know the error envelope's shape.
					 */}
					{mutationError && (
						<Alert
							severity="error"
							onClose={onDismissMutationError}
							sx={{ mb: 1, fontSize: '0.8rem' }}
						>
							{mutationError}
						</Alert>
					)}

					{/*
					 * Cards presenter is purely presentational; receives the cards array and a
					 * delete callback. No listId is passed: each card already carries its own,
					 * which CardItem uses as its sortable group. The card drop zone is the
					 * whole column surface above, not this element (see cardDropRef).
					 */}
					<Cards
						cards={cards}
						loading={cardsLoading}
						error={cardsError}
						onDeleteCard={handleDeleteCard}
						onEditCard={handleEditCard}
					/>

					{/*
					 * Inline add-card form — conditionally rendered when isAddingCard is true.
					 *
					 * The `data-card-form` attribute is used as a CSS selector anchor so the
					 * title field's Enter key handler can focus the priority dropdown via
					 * querySelector('[role="combobox"]') without a ref.
					 *
					 * The onBlur guard closes the form when focus leaves the entire form
					 * container, but ignores blur events caused by clicking into a MUI
					 * Select listbox popover (which is rendered outside the form in the DOM).
					 */}
					{isAddingCard && cardsReady && (
						<Box
							data-card-form
							onKeyDown={handleFormKeyDown}
							onBlur={(e) => {
								const focusLeftForm = !e.currentTarget.contains(e.relatedTarget);
								const focusedAMuiPopover = e.relatedTarget?.closest('[role="listbox"]');
								if (focusLeftForm && !focusedAMuiPopover) handleCancelCard();
							}}
							sx={{
								mt: 1,
								display: 'flex',
								flexDirection: 'column',
								gap: 1,
								bgcolor: 'background.paper',
								border: '1px solid',
								borderColor: 'divider',
								borderRadius: '8px',
								p: 1.5,
							}}
						>
							{/* Card title input — auto-focuses when the form opens. */}
							<TextField
								autoFocus
								placeholder="Enter card title…"
								value={newCardTitle}
								onChange={(e) => setNewCardTitle(e.target.value)}
								inputRef={titleRef}
								onKeyDown={(e) => {
									if (e.key === 'Enter' && !e.shiftKey) {
										e.preventDefault();
										e.currentTarget
											.closest('[data-card-form]')
											?.querySelector('[role="combobox"]')
											?.focus();
									}
								}}
								size="small"
								fullWidth
								slotProps={{
									htmlInput: { 'aria-label': 'Card title', maxLength: CARD_TITLE_MAX_LENGTH },
									input: { sx: { fontSize: '0.9rem' } },
								}}
							/>

							{/* Action row — priority dropdown, submit button, and cancel button. */}
							<Stack direction="row" spacing={1} alignItems="center">
								<FormControl size="small" sx={{ minWidth: 110 }}>
									<Select
										value={newCardPriority}
										onChange={(e) => setNewCardPriority(e.target.value)}
										onClose={handlePriorityClose}
										inputProps={{ 'aria-label': 'Priority' }}
										sx={{ fontSize: '0.9rem' }}
									>
										{PRIORITIES.map((p) => (
											<MenuItem key={p} value={p}>
												{p}
											</MenuItem>
										))}
									</Select>
								</FormControl>
								<Box
									component="button"
									ref={addButtonRef}
									onClick={handleCreateCard}
									/*
									 * aria-disabled, not disabled: a focused button that becomes
									 * disabled loses focus to nowhere, and the form's onBlur
									 * then closed the form mid-create. handleCreateCard ignores
									 * clicks while busy instead.
									 */
									aria-disabled={isSubmitting}
									sx={{
										px: 2,
										py: 0.75,
										bgcolor: 'primary.main',
										color: 'text.primary',
										border: 'none',
										borderRadius: '6px',
										cursor: 'pointer',
										fontWeight: 600,
										fontSize: '0.875rem',
										'&[aria-disabled="true"]': { opacity: 0.5, cursor: 'default' },
									}}
								>
									{isSubmitting ? '…' : 'Add'}
								</Box>
								<IconButton
									size="small"
									aria-label="Cancel"
									onClick={handleCancelCard}
									sx={{ color: 'secondary.main', p: 0.5 }}
								>
									<CloseIcon fontSize="small" />
								</IconButton>
							</Stack>
						</Box>
					)}
				</Box>
			</Box>
		</Box>
	);
}
