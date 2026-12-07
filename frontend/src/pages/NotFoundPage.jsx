/**
 * @file NotFoundPage.jsx
 * @description Page shown for any URL no other route matches. Without it,
 * React Router falls back to its developer error screen ("Unexpected
 * Application Error! 404 Not Found").
 *
 * Hierarchy:
 *   router (src/app/routes.jsx)
 *     └─ NotFoundPage  ← YOU ARE HERE (path "*")
 */

import { Box, Button, Typography } from '@mui/material';
import { Link } from 'react-router';

/**
 * Says the page doesn't exist and links back to the boards list.
 *
 * @component
 * @returns {JSX.Element}
 */
export default function NotFoundPage() {
	return (
		<Box
			component="main"
			sx={{
				display: 'flex',
				flexDirection: 'column',
				alignItems: 'center',
				gap: 2,
				py: 10,
				px: 2,
				textAlign: 'center',
			}}
		>
			<Typography variant="h5" component="h1" sx={{ fontWeight: 600 }}>
				Page not found
			</Typography>
			<Typography color="text.secondary">There's nothing at this address.</Typography>
			<Button component={Link} to="/boards" variant="contained">
				Go to boards
			</Button>
		</Box>
	);
}
