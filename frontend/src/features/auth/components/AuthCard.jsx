/**
 * @fileoverview The centred card the signed-out pages share (forgot and reset
 * password): a heading, then the page's own content. Pass `onSubmit` to make
 * the card a form.
 */

import { Box, Paper, Typography } from '@mui/material';

/**
 * @param {Object} props
 * @param {string} props.title - The page heading.
 * @param {(event: import('react').FormEvent) => void} [props.onSubmit]
 * @param {import('react').ReactNode} props.children
 */
export default function AuthCard({ title, onSubmit, children }) {
	return (
		<Box
			component="main"
			sx={{ display: 'flex', justifyContent: 'center', px: 2, py: { xs: 6, sm: 10 } }}
		>
			<Paper
				component={onSubmit ? 'form' : 'section'}
				onSubmit={onSubmit}
				noValidate={onSubmit ? true : undefined}
				aria-labelledby="auth-card-title"
				sx={{
					width: '100%',
					maxWidth: 400,
					p: 4,
					display: 'flex',
					flexDirection: 'column',
					gap: 2,
				}}
			>
				<Typography id="auth-card-title" variant="h5" component="h1" sx={{ fontWeight: 600 }}>
					{title}
				</Typography>
				{children}
			</Paper>
		</Box>
	);
}
