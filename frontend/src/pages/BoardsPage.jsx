/**
 * @file BoardsPage.jsx
 * @description Route-level page component for the boards listing view.
 *
 * Rendered when the user navigates to `/boards`. Acts as a thin composition
 * root — it delegates all data-fetching and rendering to the `Boards` feature
 * component, keeping the pages layer free of business logic.
 *
 * Route: `/boards`
 */

/*
 * Import
 * ───────────────────────────────────────────────────────────────────────────
 * Boards — feature component that fetches all boards via `useBoards` and
 *          renders them as a responsive grid of BoardCard items.
 */
import { Box, Typography } from '@mui/material';
import { AccountMenu } from '../features/auth/index.js';
import { Boards } from '../features/boards/index.js';

/**
 * BoardsPage component.
 *
 * Thin page wrapper: a header with the page title and the account menu,
 * then the `Boards` feature component, where all data-fetching and
 * presentation logic lives.
 *
 * @component
 * @returns {JSX.Element} The full boards listing view.
 */
export default function BoardsPage() {
	return (
		<>
			<Box
				component="header"
				sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}
			>
				<Typography variant="h5" component="h1" sx={{ fontWeight: 600 }}>
					Boards
				</Typography>
				<AccountMenu />
			</Box>
			<Boards />
		</>
	);
}
