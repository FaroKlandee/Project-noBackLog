/**
 * @file SubtaskProgress.jsx
 * @description How far through its checklist a card is: "2/5", a thin bar and
 * the percentage. Violet while in progress, green once every subtask is done.
 *
 * Used on the board's cards (CardItem, CardPreview) and at the top of the card
 * dialog's Subtasks section.
 */

import { Box, LinearProgress, Stack, Typography } from '@mui/material';

import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';

/* The theme's green (the Low priority text colour), for a finished checklist. */
const COMPLETE_COLOR = '#34D399';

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
			<Box sx={{ flexGrow: 1, minWidth: 24 }}>
				<LinearProgress
					variant="determinate"
					value={percent}
					aria-label={`Subtasks: ${done} of ${total} done`}
					sx={(theme) => ({
						height: 4,
						borderRadius: 2,
						bgcolor: theme.palette.divider,
						'& .MuiLinearProgress-bar': {
							borderRadius: 2,
							bgcolor: complete ? COMPLETE_COLOR : theme.palette.primary.main,
						},
					})}
				/>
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
