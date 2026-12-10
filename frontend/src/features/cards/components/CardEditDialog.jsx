/**
 * @file CardEditDialog.jsx
 * @description Modal dialog for editing a card's title, description, priority,
 * and time estimate, and for tracking time against it.
 *
 * Opened from CardItem's context menu ("Edit") or a click on a card's body
 * (both wired in CardItem.jsx and threaded up through Cards.jsx and
 * ListColumn.jsx). The board-level owner, BoardDetailPage, holds the open/closed
 * state and derives the live `card` object every render, so a background drag
 * or another tab's edit is always reflected while the dialog is open — this
 * component only owns the in-progress drafts.
 *
 * Unlike a typical form dialog, there is no single Save/Cancel footer — each
 * field commits independently, Trello-style:
 *   - Title    — click-to-edit heading; Enter/blur commits, Escape discards.
 *   - Priority — commits immediately on selection.
 *   - Description / Time Estimate — free-text fields where a Save button
 *     reveals itself once the draft differs from the saved value, so a
 *     stray blur mid-thought can't silently commit a half-typed edit.
 *     In the description, Enter saves too (and the field lets go of focus);
 *     Ctrl/Cmd+Enter or Shift+Enter adds a new line.
 *   - Time tracking — delegated to TimeLogSection (features/timeLogs), which
 *     owns its own Start/Finish/Delete requests against /api/timelogs.
 *   - Subtasks — delegated to SubtaskSection (features/subtasks), which owns
 *     its own requests against /api/subtasks and reports the done/total
 *     counts back up through onSubtaskProgressChange.
 * The dialog only closes via the header's close button.
 *
 * Hierarchy:
 *   BoardDetailPage (src/pages/BoardDetailPage.jsx)
 *     └─ CardEditDialog  ← YOU ARE HERE
 *          ├─ TimeLogSection (features/timeLogs)
 *          └─ SubtaskSection (features/subtasks)
 */

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import {
	Alert,
	Box,
	Button,
	Dialog,
	FormControl,
	IconButton,
	InputLabel,
	MenuItem,
	Select,
	Stack,
	TextField,
	Typography,
	useMediaQuery,
	useTheme,
} from '@mui/material';

import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CloseIcon from '@mui/icons-material/Close';
import SubjectIcon from '@mui/icons-material/Subject';

import FieldLabel from '../../../shared/components/FieldLabel';
import { SubtaskSection } from '../../subtasks';
import { TimeLogSection } from '../../timeLogs';
import { CARD_TITLE_MAX_LENGTH, PRIORITIES } from '../constants';

const DESCRIPTION_MAX_LENGTH = 2000;
const TIME_ESTIMATE_MAX_LENGTH = 50;

/**
 * CardEditDialog component.
 *
 * @component
 * @param {Object}        props
 * @param {boolean}        props.open    - Whether the dialog is visible.
 * @param {Object|null}    props.card    - The live card being edited, or null
 *   when no card is open. Shape: `{ id, title, description, priority, timeEstimate, listId }`.
 * @param {Function}       props.onClose - Called to close the dialog.
 * @param {Function}       props.onSave  - `async (partialFields) => void`, called
 *   with only the field(s) that changed, e.g. `{ title }` or `{ description }`.
 *   Must throw on failure — the dialog stays open and shows the error inline,
 *   next to the field that failed to save.
 * @param {Function}       [props.onSubtaskProgressChange] - Called with
 *   `{ done, total }` when the card's subtasks load and whenever they change.
 * @returns {JSX.Element} The rendered dialog.
 */
export default function CardEditDialog({ open, card, onClose, onSave, onSubtaskProgressChange }) {
	/*
	 * On a phone (below the `sm` breakpoint, 600px) the dialog fills the
	 * screen: a floating panel would leave a thin strip of board around a
	 * cramped form.
	 */
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));

	/*
	 * Title
	 * ─────────────────────────────────────────────────────────────────────
	 * title          — the saved value, shown as a heading; updated optimistically
	 *                  on commit (reverted if the save fails).
	 * isEditingTitle — toggles the heading between static text and an input.
	 * titleDraft     — controlled value for the input while editing.
	 */
	const [title, setTitle] = useState('');
	const [isEditingTitle, setIsEditingTitle] = useState(false);
	const [titleDraft, setTitleDraft] = useState('');
	const [titleSaving, setTitleSaving] = useState(false);
	const [titleError, setTitleError] = useState(null);

	/*
	 * Priority — commits immediately on change; reverted on failure.
	 */
	const [priority, setPriority] = useState('Medium');
	const [priorityError, setPriorityError] = useState(null);

	/*
	 * Description / Time Estimate — free-text drafts. Each shows an inline
	 * Save/Discard pair once its draft differs from `card`'s saved value.
	 */
	const [description, setDescription] = useState('');
	const [descriptionSaving, setDescriptionSaving] = useState(false);
	const [descriptionError, setDescriptionError] = useState(null);
	/* Where the caret goes after Ctrl+Enter inserts a line break (see below). */
	const descriptionRef = useRef(null);
	const descriptionCaret = useRef(null);

	const [timeEstimate, setTimeEstimate] = useState('');
	const [timeEstimateSaving, setTimeEstimateSaving] = useState(false);
	const [timeEstimateError, setTimeEstimateError] = useState(null);

	/*
	 * Re-seed every draft whenever a *different* card opens. Keyed on
	 * `card?.id` rather than the `card` object itself — see the file header.
	 */
	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed on card?.id, not card, by design — see file header.
	useEffect(() => {
		if (!open || !card) return;
		setTitle(card.title ?? '');
		setIsEditingTitle(false);
		setTitleError(null);
		setPriority(card.priority ?? 'Medium');
		setPriorityError(null);
		setDescription(card.description ?? '');
		setDescriptionError(null);
		setTimeEstimate(card.timeEstimate ?? '');
		setTimeEstimateError(null);
	}, [open, card?.id]);

	/*
	 * Accessibility wiring
	 * ─────────────────────────────────────────────────────────────────────
	 * titleId names the dialog (aria-labelledby). It sits on a wrapper around
	 * the title rather than on the button or input themselves, so the name is
	 * computed from content in both modes: the button's text, or the input's
	 * value while editing (pointing at the input directly would yield its
	 * aria-label, "Card title", instead).
	 * estimateId / descriptionId tie each FieldLabel <label> to its input.
	 * restoreTitleFocus — set when an edit ends from the keyboard (Enter /
	 * Escape), so focus returns to the heading button instead of falling to
	 * the dialog root when the input unmounts. Not set on blur: the user has
	 * already moved focus elsewhere, and pulling it back would fight them.
	 */
	const titleId = useId();
	const estimateId = useId();
	const descriptionId = useId();
	const titleButtonRef = useRef(null);
	const restoreTitleFocus = useRef(false);

	useEffect(() => {
		if (!isEditingTitle && restoreTitleFocus.current) {
			restoreTitleFocus.current = false;
			titleButtonRef.current?.focus();
		}
	}, [isEditingTitle]);

	const isDescriptionDirty = description !== (card?.description ?? '');
	const isTimeEstimateDirty = timeEstimate !== (card?.timeEstimate ?? '');

	/**
	 * Enter title edit mode, seeding the draft from the current title.
	 */
	function handleTitleClick() {
		setTitleDraft(title);
		setTitleError(null);
		setIsEditingTitle(true);
	}

	/**
	 * Commit the title edit. A blank or unchanged draft is silently discarded
	 * rather than sent to the server (mirrors ListColumn's title rename).
	 */
	async function commitTitle() {
		const trimmed = titleDraft.trim();
		setIsEditingTitle(false);
		if (trimmed === '' || trimmed === title) return;

		const previous = title;
		setTitle(trimmed);
		setTitleSaving(true);
		setTitleError(null);
		try {
			await onSave({ title: trimmed });
		} catch (err) {
			setTitle(previous);
			setTitleError(err.message);
		} finally {
			setTitleSaving(false);
		}
	}

	/*
	 * Both branches stop propagation, not just preventDefault: this input sits
	 * inside a MUI Dialog, and Dialog's own Modal listens for Escape on an
	 * ancestor to close itself. preventDefault alone doesn't stop the bubble,
	 * so an unguarded Escape here would cancel the title edit AND close the
	 * whole dialog in the same keystroke.
	 */
	function handleTitleKeyDown(e) {
		if (e.key === 'Enter') {
			e.preventDefault();
			e.stopPropagation();
			restoreTitleFocus.current = true;
			commitTitle();
		}
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			restoreTitleFocus.current = true;
			setIsEditingTitle(false);
		}
	}

	/**
	 * Commit a priority change immediately, reverting on failure.
	 */
	async function handlePriorityChange(e) {
		const value = e.target.value;
		const previous = priority;
		setPriority(value);
		setPriorityError(null);
		try {
			await onSave({ priority: value });
		} catch (err) {
			setPriority(previous);
			setPriorityError(err.message);
		}
	}

	/** @returns {Promise<boolean>} Whether the save went through. */
	async function handleSaveDescription() {
		setDescriptionSaving(true);
		setDescriptionError(null);
		try {
			await onSave({ description });
			return true;
		} catch (err) {
			setDescriptionError(err.message);
			return false;
		} finally {
			setDescriptionSaving(false);
		}
	}

	/*
	 * Put the caret back after a Ctrl+Enter line break. Replacing the
	 * controlled value would otherwise leave it at the end of the text.
	 */
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs after each description change, which is when the caret needs putting back.
	useLayoutEffect(() => {
		if (descriptionCaret.current === null) return;
		descriptionRef.current?.setSelectionRange(descriptionCaret.current, descriptionCaret.current);
		descriptionCaret.current = null;
	}, [description]);

	/**
	 * Enter saves the description; Ctrl/Cmd+Enter or Shift+Enter adds a new
	 * line instead. Shift+Enter is left to the browser; Ctrl+Enter makes no
	 * new line on its own, so it is inserted here at the caret (replacing any
	 * selection, and never past the length limit). Enter mid-composition (an
	 * IME picking a character) is left alone.
	 *
	 * Once an Enter save goes through, the field lets go of focus, so the
	 * edit reads as finished. A failed save keeps focus for a retry.
	 *
	 * @param {React.KeyboardEvent} e
	 */
	function handleDescriptionKeyDown(e) {
		if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.shiftKey) return;
		e.preventDefault();
		if (e.ctrlKey || e.metaKey) {
			/* The TextField puts onKeyDown on its wrapper, so read the textarea itself. */
			const { selectionStart, selectionEnd, value } = descriptionRef.current;
			const next = `${value.slice(0, selectionStart)}\n${value.slice(selectionEnd)}`;
			if (next.length > DESCRIPTION_MAX_LENGTH) return;
			descriptionCaret.current = selectionStart + 1;
			setDescription(next);
			return;
		}
		if (!isDescriptionDirty || descriptionSaving) return;
		handleSaveDescription().then((saved) => {
			if (saved) descriptionRef.current?.blur();
		});
	}

	function handleDiscardDescription() {
		setDescription(card?.description ?? '');
		setDescriptionError(null);
	}

	async function handleSaveTimeEstimate() {
		setTimeEstimateSaving(true);
		setTimeEstimateError(null);
		try {
			await onSave({ timeEstimate });
		} catch (err) {
			setTimeEstimateError(err.message);
		} finally {
			setTimeEstimateSaving(false);
		}
	}

	function handleDiscardTimeEstimate() {
		setTimeEstimate(card?.timeEstimate ?? '');
		setTimeEstimateError(null);
	}

	return (
		<Dialog
			open={open}
			onClose={onClose}
			aria-labelledby={titleId}
			maxWidth={false}
			fullScreen={fullScreen}
			slotProps={{
				paper: {
					sx: fullScreen ? { borderRadius: 0, border: 'none' } : { width: 1080, maxWidth: '92vw' },
				},
			}}
		>
			{/* Header — click-to-edit title + close button. */}
			<Box sx={{ px: { xs: 2.5, sm: 4 }, pt: { xs: 2.5, sm: 3.5 }, pb: 2.5 }}>
				<Stack direction="row" alignItems="flex-start" spacing={2}>
					<Box sx={{ flexGrow: 1, minWidth: 0 }}>
						<Box id={titleId}>
							{isEditingTitle ? (
								<TextField
									autoFocus
									fullWidth
									multiline
									value={titleDraft}
									/* Multiline only so long titles wrap; a pasted line break becomes a space. */
									onChange={(e) => setTitleDraft(e.target.value.replace(/\r?\n/g, ' '))}
									onKeyDown={handleTitleKeyDown}
									onBlur={commitTitle}
									onFocus={(e) => e.currentTarget.select()}
									size="small"
									slotProps={{
										htmlInput: {
											'aria-label': 'Card title',
											maxLength: CARD_TITLE_MAX_LENGTH,
										},
									}}
									sx={{
										'& .MuiOutlinedInput-root': {
											fontSize: { xs: '1.375rem', sm: '1.75rem' },
											fontWeight: 700,
										},
									}}
								/>
							) : (
								/*
								 * A real <button> (not a clickable Typography) so the title is
								 * reachable with Tab and opens the editor with Enter/Space.
								 * The sx resets the browser's button chrome so it still
								 * reads as a heading.
								 */
								<Typography
									component="button"
									type="button"
									ref={titleButtonRef}
									onClick={handleTitleClick}
									sx={{
										display: 'block',
										width: '100%',
										textAlign: 'left',
										font: 'inherit',
										background: 'none',
										border: 0,
										fontSize: { xs: '1.375rem', sm: '1.75rem' },
										fontWeight: 700,
										overflowWrap: 'anywhere',
										color: 'text.primary',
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
									{title}
								</Typography>
							)}
						</Box>
						{(titleSaving || isEditingTitle) && (
							<Typography variant="caption" sx={{ color: 'text.secondary', pl: 0.5 }}>
								{titleSaving ? 'Saving…' : 'Enter to save, Esc to cancel'}
							</Typography>
						)}
						{titleError && (
							<Alert severity="error" sx={{ mt: 1 }} onClose={() => setTitleError(null)}>
								{titleError}
							</Alert>
						)}
					</Box>
					<IconButton
						aria-label="Close"
						onClick={onClose}
						size="small"
						sx={{ color: 'secondary.main', mt: -0.5 }}
					>
						<CloseIcon />
					</IconButton>
				</Stack>
			</Box>

			<Box sx={{ px: { xs: 2.5, sm: 4 }, pb: 4 }}>
				<Stack spacing={3}>
					{/* Priority — left as the existing dropdown control (unchanged). */}
					<FormControl size="small" fullWidth>
						<InputLabel id="card-edit-priority-label">Priority</InputLabel>
						<Select
							labelId="card-edit-priority-label"
							label="Priority"
							value={priority}
							onChange={handlePriorityChange}
						>
							{PRIORITIES.map((p) => (
								<MenuItem key={p} value={p}>
									{p}
								</MenuItem>
							))}
						</Select>
						{priorityError && (
							<Alert severity="error" sx={{ mt: 1 }} onClose={() => setPriorityError(null)}>
								{priorityError}
							</Alert>
						)}
					</FormControl>

					{/* Time estimate — free text (e.g. "1 day", "4h"); saves independently. */}
					<Box>
						<FieldLabel htmlFor={estimateId} icon={<AccessTimeIcon sx={{ fontSize: '1rem' }} />}>
							Time estimate
						</FieldLabel>
						<TextField
							id={estimateId}
							fullWidth
							size="small"
							placeholder="e.g. 1 day, 4h"
							value={timeEstimate}
							onChange={(e) => setTimeEstimate(e.target.value)}
							error={!!timeEstimateError}
							slotProps={{ htmlInput: { maxLength: TIME_ESTIMATE_MAX_LENGTH } }}
						/>
						{isTimeEstimateDirty && (
							<Stack direction="row" spacing={1} sx={{ mt: 1 }}>
								<Button
									size="small"
									variant="contained"
									onClick={handleSaveTimeEstimate}
									disabled={timeEstimateSaving}
								>
									{timeEstimateSaving ? 'Saving…' : 'Save'}
								</Button>
								<Button
									size="small"
									onClick={handleDiscardTimeEstimate}
									disabled={timeEstimateSaving}
								>
									Discard
								</Button>
							</Stack>
						)}
						{timeEstimateError && (
							<Alert severity="error" sx={{ mt: 1 }} onClose={() => setTimeEstimateError(null)}>
								{timeEstimateError}
							</Alert>
						)}
					</Box>

					{/* Time tracking — Start/Finish timers; entries capped server-side. */}
					{card && <TimeLogSection cardId={card.id} />}

					{/* Description — free text; saves independently. */}
					<Box>
						<FieldLabel htmlFor={descriptionId} icon={<SubjectIcon sx={{ fontSize: '1rem' }} />}>
							Description
						</FieldLabel>
						<TextField
							id={descriptionId}
							fullWidth
							multiline
							minRows={6}
							placeholder="Add a detailed description, acceptance criteria, or notes…"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							onKeyDown={handleDescriptionKeyDown}
							inputRef={descriptionRef}
							error={!!descriptionError}
							helperText={`${description.length}/${DESCRIPTION_MAX_LENGTH}`}
							slotProps={{ htmlInput: { maxLength: DESCRIPTION_MAX_LENGTH } }}
						/>
						{isDescriptionDirty && (
							<Stack
								direction="row"
								spacing={1}
								useFlexGap
								sx={{ mt: 1, alignItems: 'center', flexWrap: 'wrap' }}
							>
								<Button
									size="small"
									variant="contained"
									onClick={handleSaveDescription}
									disabled={descriptionSaving}
								>
									{descriptionSaving ? 'Saving…' : 'Save'}
								</Button>
								<Button
									size="small"
									onClick={handleDiscardDescription}
									disabled={descriptionSaving}
								>
									Discard
								</Button>
								<Typography variant="caption" sx={{ color: 'text.secondary' }}>
									Enter to save, Ctrl+Enter for a new line
								</Typography>
							</Stack>
						)}
						{descriptionError && (
							<Alert severity="error" sx={{ mt: 1 }} onClose={() => setDescriptionError(null)}>
								{descriptionError}
							</Alert>
						)}
					</Box>

					{/* Subtasks — a checklist; each change saves on its own. */}
					{card && <SubtaskSection cardId={card.id} onProgressChange={onSubtaskProgressChange} />}
				</Stack>
			</Box>
		</Dialog>
	);
}
