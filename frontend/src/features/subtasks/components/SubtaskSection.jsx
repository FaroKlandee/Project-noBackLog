/**
 * @file SubtaskSection.jsx
 * @description The "Subtasks" section of the card detail dialog: a checklist
 * with a progress bar.
 *
 *   - Tick a subtask's checkbox to mark it done or not done.
 *   - Click its title to rename it: Enter or leaving the field saves, Escape
 *     cancels (without closing the dialog). An emptied title is not saved.
 *   - Delete it with the bin button.
 *   - Drag it by its grip to move it up or down the list. With the keyboard:
 *     Space on the grip picks it up, the arrow keys move it, Space drops it
 *     and Escape puts it back (without closing the dialog).
 *   - Type in "Add a subtask…" and press Enter to add one at the end; the
 *     field stays focused for the next. Escape clears a typed title.
 *
 * Past about six subtasks the list scrolls inside the section rather than
 * growing the dialog; the progress row and the add field stay in view, and
 * the list scrolls to the bottom after an add so the new subtask shows.
 *
 * Every change to the counts is reported through `onProgressChange`, so the
 * board's card can show the new "2/5" without reloading.
 *
 * Hierarchy:
 *   BoardDetailPage (src/pages/BoardDetailPage.jsx)
 *     └─ CardEditDialog (features/cards)
 *          └─ SubtaskSection  ← YOU ARE HERE
 *               └─ SubtaskProgress
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { SortableKeyboardPlugin } from '@dnd-kit/dom/sortable';
import { move } from '@dnd-kit/helpers';
import { DragDropProvider } from '@dnd-kit/react';
import { useSortable } from '@dnd-kit/react/sortable';

import {
	Alert,
	Box,
	Checkbox,
	IconButton,
	Stack,
	TextField,
	Tooltip,
	Typography,
} from '@mui/material';

import ChecklistIcon from '@mui/icons-material/Checklist';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';

import FieldLabel from '../../../shared/components/FieldLabel';
import { useCardSubtasks } from '../hooks/useCardSubtasks';
import SubtaskProgress from './SubtaskProgress';

/* Mirrors Subtask.TitleMaxLength (backend-dotnet/Models/Subtask.cs). */
export const SUBTASK_TITLE_MAX_LENGTH = 500;

/*
 * The subtask list's height before it scrolls: about six rows (a row is a
 * 38px checkbox plus 2px spacing), so a long checklist doesn't push the
 * dialog's other fields out of sight.
 */
const SUBTASK_LIST_MAX_HEIGHT = 240;

/*
 * dnd-kit's default plugins include OptimisticSortingPlugin, which moves DOM
 * nodes itself during a drag. The list is reordered from React state instead
 * (onDragOver below), as on the board, so only the keyboard plugin is kept.
 */
const SORTABLE_PLUGINS = [SortableKeyboardPlugin];

/**
 * One checklist row: drag grip, checkbox, title (click to rename) and delete
 * button. The grip is the drag handle, so pressing the title or the checkbox
 * never starts a drag.
 */
function SubtaskRow({ subtask, index, disabled, onToggle, onRename, onRemove }) {
	const { ref, handleRef, isDragSource } = useSortable({
		id: subtask.id,
		index,
		plugins: SORTABLE_PLUGINS,
	});

	const [isEditing, setIsEditing] = useState(false);
	const [draft, setDraft] = useState(subtask.title);
	/* Set by Enter/Escape so the blur that follows doesn't save a second time. */
	const finished = useRef(false);

	function startEdit() {
		finished.current = false;
		setDraft(subtask.title);
		setIsEditing(true);
	}

	function commit() {
		setIsEditing(false);
		const title = draft.trim();
		if (title !== '' && title !== subtask.title) onRename(title);
	}

	function handleKeyDown(e) {
		if (e.key === 'Enter') {
			e.preventDefault();
			finished.current = true;
			commit();
		}
		/* Stop the bubble so the dialog's own Escape handler doesn't close it too. */
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			finished.current = true;
			setIsEditing(false);
		}
	}

	return (
		<Stack
			ref={ref}
			direction="row"
			alignItems="flex-start"
			spacing={0.5}
			sx={(theme) => ({
				minHeight: 36,
				borderRadius: 1,
				bgcolor: isDragSource ? theme.palette.action.selected : 'transparent',
				boxShadow: isDragSource ? theme.shadows[4] : 'none',
			})}
		>
			<IconButton
				ref={handleRef}
				size="small"
				aria-label={`Reorder subtask: ${subtask.title}`}
				sx={{
					color: 'text.secondary',
					mt: 0.25,
					px: 0,
					cursor: isDragSource ? 'grabbing' : 'grab',
					touchAction: 'none',
				}}
			>
				<DragIndicatorIcon fontSize="small" />
			</IconButton>
			<Checkbox
				size="small"
				checked={subtask.isDone}
				disabled={disabled}
				onChange={onToggle}
				slotProps={{ input: { 'aria-label': `Done: ${subtask.title}` } }}
				sx={{ p: 0.75, color: 'secondary.main' }}
			/>
			<Box sx={{ flexGrow: 1, minWidth: 0, pt: 0.5 }}>
				{isEditing ? (
					<TextField
						autoFocus
						fullWidth
						multiline
						size="small"
						value={draft}
						onChange={(e) => setDraft(e.target.value.replace(/\r?\n/g, ' '))}
						onKeyDown={handleKeyDown}
						onBlur={() => {
							if (!finished.current) commit();
						}}
						slotProps={{
							htmlInput: {
								'aria-label': 'Subtask title',
								maxLength: SUBTASK_TITLE_MAX_LENGTH,
							},
						}}
					/>
				) : (
					/* A real <button>, so the title is reachable with Tab and opens with Enter/Space. */
					<Typography
						component="button"
						type="button"
						onClick={startEdit}
						disabled={disabled}
						aria-label={`Rename subtask: ${subtask.title}`}
						sx={{
							display: 'block',
							width: '100%',
							textAlign: 'left',
							font: 'inherit',
							fontSize: '0.9rem',
							background: 'none',
							border: 0,
							borderRadius: 1,
							px: 0.5,
							py: 0.25,
							cursor: 'pointer',
							overflowWrap: 'anywhere',
							color: subtask.isDone ? 'secondary.main' : 'text.primary',
							textDecoration: subtask.isDone ? 'line-through' : 'none',
							'&:hover': { bgcolor: 'action.hover' },
							'&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
						}}
					>
						{subtask.title}
					</Typography>
				)}
			</Box>
			<Tooltip title="Delete subtask">
				<span>
					<IconButton
						size="small"
						aria-label={`Delete subtask: ${subtask.title}`}
						disabled={disabled}
						onClick={onRemove}
						sx={{ color: 'text.secondary', mt: 0.25 }}
					>
						<DeleteOutlineIcon fontSize="small" />
					</IconButton>
				</span>
			</Tooltip>
		</Stack>
	);
}

/**
 * @component
 * @param {Object}   props
 * @param {number}   props.cardId - The card whose checklist this is.
 * @param {(progress: { done: number, total: number }) => void} [props.onProgressChange]
 *   Called with the counts once loaded and after every change.
 * @returns {JSX.Element}
 */
export default function SubtaskSection({ cardId, onProgressChange }) {
	const { subtasks, isLoading, isLoaded, error, progress, add, toggle, rename, remove, reorder } =
		useCardSubtasks(cardId);

	/*
	 * The order shown while a drag is under way, or null when none is. It
	 * starts as the saved order and follows the pointer (or arrow keys) on
	 * every hover, then is saved on drop or dropped on cancel.
	 */
	const [dragOrder, setDragOrder] = useState(null);
	const shown = dragOrder ?? subtasks;

	const [newTitle, setNewTitle] = useState('');
	/*
	 * isAdding guards against a second add while one is in flight. The field
	 * isn't disabled meanwhile: disabling it would drop focus, and the next
	 * subtask should be typeable straight away.
	 */
	const [isAdding, setIsAdding] = useState(false);
	/* busyId — the subtask with a rename or delete in flight. */
	const [busyId, setBusyId] = useState(null);
	const [actionError, setActionError] = useState(null);

	/* Clear a stale error or draft when a different card opens. */
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset keyed on cardId by design.
	useEffect(() => {
		setNewTitle('');
		setActionError(null);
		setBusyId(null);
	}, [cardId]);

	/*
	 * Report the counts once they're known and whenever they change. The
	 * callback is read through a ref so a new function each render from the
	 * parent doesn't re-report unchanged counts.
	 */
	const onProgressChangeRef = useRef(onProgressChange);
	onProgressChangeRef.current = onProgressChange;
	useEffect(() => {
		if (isLoaded) onProgressChangeRef.current?.({ done: progress.done, total: progress.total });
	}, [isLoaded, progress.done, progress.total]);

	async function run(key, action) {
		setBusyId(key);
		setActionError(null);
		try {
			await action();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setBusyId(null);
		}
	}

	/*
	 * After an add, show the new subtask at the bottom of the scrolling list.
	 * Set in handleAdd and consumed once the longer list has rendered.
	 */
	const listRef = useRef(null);
	const scrollToEndRef = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the list grows, read through the ref.
	useLayoutEffect(() => {
		if (!scrollToEndRef.current || !listRef.current) return;
		scrollToEndRef.current = false;
		listRef.current.scrollTop = listRef.current.scrollHeight;
	}, [subtasks.length]);

	function handleDragEnd(event) {
		const order = dragOrder;
		setDragOrder(null);
		if (event.canceled || !order) return;
		const ids = order.map((subtask) => subtask.id);
		if (ids.every((id, i) => id === subtasks[i]?.id)) return;
		run(null, () => reorder(ids));
	}

	/*
	 * Escape that ends a keyboard drag reaches the dialog too, which would
	 * close. dnd-kit's keyboard sensor marks that key handled (preventDefault)
	 * before React sees it, so a handled Escape stops here. The title and add
	 * fields stop their own Escapes already.
	 */
	function handleSectionKeyDown(e) {
		if (e.key === 'Escape' && e.defaultPrevented) e.stopPropagation();
	}

	async function handleAdd() {
		const title = newTitle.trim();
		if (title === '' || isAdding) return;
		setIsAdding(true);
		setActionError(null);
		try {
			scrollToEndRef.current = true;
			await add(title);
			setNewTitle('');
		} catch (err) {
			scrollToEndRef.current = false;
			setActionError(err.message);
		} finally {
			setIsAdding(false);
		}
	}

	function handleAddKeyDown(e) {
		if (e.key === 'Enter') {
			e.preventDefault();
			handleAdd();
		}
		/* Escape clears a typed title; on an empty field it closes the dialog as usual. */
		if (e.key === 'Escape' && newTitle !== '') {
			e.preventDefault();
			e.stopPropagation();
			setNewTitle('');
		}
	}

	return (
		<Box onKeyDown={handleSectionKeyDown}>
			<FieldLabel icon={<ChecklistIcon sx={{ fontSize: '1rem' }} />}>Subtasks</FieldLabel>

			<Box
				sx={(theme) => ({
					mt: 0.5,
					p: 1.5,
					bgcolor: theme.palette.background.surface,
					border: `1px solid ${theme.palette.divider}`,
					borderRadius: '8px',
				})}
			>
				{isLoading ? (
					<Typography variant="body2" sx={{ color: 'text.secondary' }}>
						Loading subtasks…
					</Typography>
				) : error ? (
					<Alert severity="error">{error}</Alert>
				) : (
					<Stack spacing={1}>
						{progress.total > 0 ? (
							<Box sx={{ pb: 0.5 }}>
								<SubtaskProgress done={progress.done} total={progress.total} showIcon={false} />
							</Box>
						) : (
							<Typography variant="body2" sx={{ color: 'text.secondary' }}>
								No subtasks yet.
							</Typography>
						)}

						{subtasks.length > 0 && (
							<DragDropProvider
								onDragStart={() => setDragOrder(subtasks)}
								onDragOver={(event) => setDragOrder((prev) => (prev ? move(prev, event) : prev))}
								onDragEnd={handleDragEnd}
							>
								<Stack
									ref={listRef}
									spacing={0.25}
									component="section"
									aria-label="Subtask list"
									sx={{
										maxHeight: SUBTASK_LIST_MAX_HEIGHT,
										overflowY: 'auto',
										overscrollBehavior: 'contain',
										pr: 0.5,
									}}
								>
									{shown.map((subtask, index) => (
										<SubtaskRow
											key={subtask.id}
											subtask={subtask}
											index={index}
											disabled={busyId === subtask.id}
											onToggle={() => run(null, () => toggle(subtask.id))}
											onRename={(title) => run(subtask.id, () => rename(subtask.id, title))}
											onRemove={() => run(subtask.id, () => remove(subtask.id))}
										/>
									))}
								</Stack>
							</DragDropProvider>
						)}

						<TextField
							fullWidth
							size="small"
							placeholder="Add a subtask…"
							value={newTitle}
							onChange={(e) => setNewTitle(e.target.value)}
							onKeyDown={handleAddKeyDown}
							helperText={newTitle.trim() !== '' ? 'Enter to add, Esc to clear' : ' '}
							slotProps={{
								htmlInput: {
									'aria-label': 'New subtask',
									maxLength: SUBTASK_TITLE_MAX_LENGTH,
								},
								formHelperText: { sx: { mx: 0.5 } },
							}}
						/>
					</Stack>
				)}

				{actionError && (
					<Alert severity="error" sx={{ mt: 1 }} onClose={() => setActionError(null)}>
						{actionError}
					</Alert>
				)}
			</Box>
		</Box>
	);
}
