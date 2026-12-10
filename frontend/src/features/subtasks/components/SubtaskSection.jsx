/**
 * @file SubtaskSection.jsx
 * @description The "Subtasks" section of the card detail dialog: a checklist
 * with a progress bar.
 *
 *   - Tick a subtask's checkbox to mark it done or not done.
 *   - Click its title to rename it: Enter or leaving the field saves, Escape
 *     cancels (without closing the dialog). An emptied title is not saved.
 *   - Delete it with the bin button.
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

/**
 * One checklist row: checkbox, title (click to rename) and delete button.
 */
function SubtaskRow({ subtask, disabled, onToggle, onRename, onRemove }) {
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
		<Stack direction="row" alignItems="flex-start" spacing={0.5} sx={{ minHeight: 36 }}>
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
	const { subtasks, isLoading, isLoaded, error, progress, add, toggle, rename, remove } =
		useCardSubtasks(cardId);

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
		<Box>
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
								{subtasks.map((subtask) => (
									<SubtaskRow
										key={subtask.id}
										subtask={subtask}
										disabled={busyId === subtask.id}
										onToggle={() => run(null, () => toggle(subtask.id))}
										onRename={(title) => run(subtask.id, () => rename(subtask.id, title))}
										onRemove={() => run(subtask.id, () => remove(subtask.id))}
									/>
								))}
							</Stack>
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
