/**
 * @file SubtaskProgress.jsx
 * @description How far through its checklist a card is: "2/5", a row of
 * rectangles (one per subtask, filled for each one done, from the left) and the
 * percentage. Violet while in progress, green once every subtask is done.
 *
 * Used on the board's cards (CardItem, CardPreview) and at the top of the card
 * dialog's Subtasks section.
 */

import { Box, Stack, Typography } from '@mui/material';

import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';

/* The theme's green (the Low priority text colour), for a finished checklist. */
const COMPLETE_COLOR = '#34D399';

/*
 * Past this many subtasks the gaps between rectangles narrow, so the filled
 * part still reads as a bar on a narrow board card rather than mostly gaps.
 */
const DENSE_SEGMENTS = 20;

/**
 * @param {number} done
 * @param {number} total
 * @returns {number} Whole percent done, 0 when there are no subtasks.
 */
export function percentDone(done, total) {
	return total === 0 ? 0 : Math.round((done / total) * 100);
}

/**
 * @component
 * @param {Object}  props
 * @param {number}  props.done  - Subtasks ticked.
 * @param {number}  props.total - All subtasks.
 * @param {boolean} [props.showIcon=true] - Lead with a checkbox icon (the board
 *   card does; the dialog section already has a labelled heading).
 * @returns {JSX.Element}
 */
export default function SubtaskProgress({ done, total, showIcon = true }) {
	const percent = percentDone(done, total);
	const complete = total > 0 && done === total;
	const color = complete ? COMPLETE_COLOR : 'secondary.main';

	return (
		<Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
			<Stack direction="row" alignItems="center" spacing={0.5} sx={{ color, flexShrink: 0 }}>
				{showIcon && <CheckBoxOutlinedIcon sx={{ fontSize: '0.95rem' }} aria-hidden />}
				<Typography
					variant="caption"
					sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'inherit' }}
				>
					{done}/{total}
				</Typography>
			</Stack>
			<Box
				role="progressbar"
				aria-label={`Subtasks: ${done} of ${total} done`}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={percent}
				sx={{
					display: 'flex',
					flexGrow: 1,
					minWidth: 24,
					gap: total > DENSE_SEGMENTS ? '1px' : '3px',
				}}
			>
				{Array.from({ length: total }, (_, index) => (
					<Box
						// biome-ignore lint/suspicious/noArrayIndexKey: the segments are identical and only their count changes.
						key={index}
						data-filled={index < done}
						sx={(theme) => ({
							flex: 1,
							minWidth: 0,
							height: 6,
							borderRadius: '1px',
							bgcolor:
								index < done
									? complete
										? COMPLETE_COLOR
										: theme.palette.primary.main
									: theme.palette.divider,
							transition: 'background-color 150ms',
						})}
					/>
				))}
			</Box>
			<Typography
				variant="caption"
				sx={{
					color,
					fontVariantNumeric: 'tabular-nums',
					flexShrink: 0,
					minWidth: '2.5em',
					textAlign: 'right',
				}}
			>
				{percent}%
			</Typography>
		</Stack>
	);
}
