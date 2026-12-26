/**
 * @file SettingsPage.jsx
 * @description Admin-only settings page at /settings (RequireAdmin guards the
 * route): the app-wide time-tracking limits, who can create an account (and
 * the invites for it), and the accounts: who is an admin, and removing them.
 *
 * Reached from the account menu, which only shows "Settings" to admins.
 */

import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { Box, Button, Paper, Typography } from '@mui/material';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import {
	AdminUsers,
	InviteManager,
	SignUpSettingsForm,
	TimeTrackingSettingsForm,
} from '../features/admin/index.js';
import { AccountMenu } from '../features/auth/index.js';

/** A titled card around one settings section. */
function Section({ id, title, children }) {
	return (
		<Paper component="section" aria-labelledby={id} sx={{ p: { xs: 2, sm: 3 } }}>
			<Typography id={id} variant="h6" component="h2" sx={{ fontWeight: 600, mb: 2 }}>
				{title}
			</Typography>
			{children}
		</Paper>
	);
}

export default function SettingsPage() {
	const [signUpMode, setSignUpMode] = useState(null);

	return (
		<Box
			component="main"
			sx={{
				maxWidth: 720,
				mx: 'auto',
				px: 2,
				py: 3,
				display: 'flex',
				flexDirection: 'column',
				gap: 3,
			}}
		>
			<Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
				<Button component={RouterLink} to="/boards" startIcon={<ArrowBackIcon />} size="small">
					Boards
				</Button>
				<Typography variant="h5" component="h1" sx={{ fontWeight: 600, ml: 1 }}>
					Settings
				</Typography>
				<Box sx={{ ml: 'auto' }}>
					<AccountMenu />
				</Box>
			</Box>

			<Section id="settings-time-tracking" title="Time tracking">
				<TimeTrackingSettingsForm />
			</Section>

			<Section id="settings-sign-up" title="Sign-up">
				<SignUpSettingsForm onChange={setSignUpMode} />
				<Typography
					id="settings-invites"
					variant="subtitle1"
					component="h3"
					sx={{ fontWeight: 600, mt: 3, mb: 1 }}
				>
					Invites
				</Typography>
				<InviteManager mode={signUpMode} />
			</Section>

			<Section id="settings-accounts" title="Accounts">
				<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
					The switch makes someone an admin, who can change everything on this page. Removing an
					account also deletes its boards.
				</Typography>
				<AdminUsers />
			</Section>
		</Box>
	);
}
