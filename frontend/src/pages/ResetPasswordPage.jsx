/**
 * @file ResetPasswordPage.jsx
 * @description Choose-a-new-password page at /reset-password, opened from
 * the emailed link (`?user=…&token=…`). On success it goes to the sign-in
 * page with a note to sign in with the new password: a reset signs out every
 * session of the account, so it doesn't sign in itself.
 *
 * A link missing its user or token, or one the API calls invalid, used or
 * expired, offers the way to ask for a new one.
 */

import { Alert, Button, Link, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router';
import { AuthCard, resetPassword } from '../features/auth/index.js';

function AskForANewLink() {
	return (
		<Typography variant="body2" color="text.secondary">
			<Link component={RouterLink} to="/forgot-password">
				Ask for a new reset link
			</Link>
		</Typography>
	);
}

export default function ResetPasswordPage() {
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const userId = searchParams.get('user');
	const token = searchParams.get('token');
	const [password, setPassword] = useState('');
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);

	if (!userId || !token) {
		return (
			<AuthCard title="Reset link incomplete">
				<Typography color="text.secondary">
					This link is missing part of its address. Open the link from the email again, or ask for a
					new one.
				</Typography>
				<AskForANewLink />
			</AuthCard>
		);
	}

	const handleSubmit = async (event) => {
		event.preventDefault();
		setError(null);
		setSaving(true);
		try {
			const response = await resetPassword(userId, token, password);
			navigate('/login', { replace: true, state: { notice: response.message } });
		} catch (err) {
			setError(err.message);
			setSaving(false);
		}
	};

	return (
		<AuthCard title="Choose a new password" onSubmit={handleSubmit}>
			{error && <Alert severity="error">{error}</Alert>}

			<TextField
				label="New password"
				type="password"
				autoComplete="new-password"
				value={password}
				onChange={(event) => setPassword(event.target.value)}
				helperText="At least 8 characters. You'll be signed out everywhere and sign in again."
				required
				autoFocus
				fullWidth
			/>

			<Button type="submit" variant="contained" disabled={saving || password === ''}>
				Set new password
			</Button>

			<AskForANewLink />
		</AuthCard>
	);
}
