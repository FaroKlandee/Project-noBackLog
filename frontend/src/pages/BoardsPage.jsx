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
 * Thin page wrapper: a padded `<main>` with a header (page title and the
 * account menu), then the `Boards` feature component, where all data-fetching and
 * presentation logic lives.
 *
 * @component
 * @returns {JSX.Element} The full boards listing view.
 */
export default function BoardsPage() {
	return (
		/*
		 * Side padding so the header and cards don't touch the screen edge on
		 * a phone; capped and centred on wide screens, like the settings page.
		 */
		<Box
			component="main"
			sx={{ maxWidth: 1280, mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 2, sm: 3 } }}
		>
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
		</Box>
	);
}
