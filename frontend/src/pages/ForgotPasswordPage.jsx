/**
 * @file ForgotPasswordPage.jsx
 * @description "Forgot password?" page at /forgot-password, linked from the
 * sign-in page. Asks for the account's email and has the API send a reset
 * link; the answer is the same whether or not the email has an account, so
 * the page always shows the server's "on its way" message.
 */

import { Alert, Button, Link, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { AuthCard, forgotPassword } from '../features/auth/index.js';

export default function ForgotPasswordPage() {
	const [email, setEmail] = useState('');
	const [sending, setSending] = useState(false);
	const [error, setError] = useState(null);
	const [sent, setSent] = useState(null);

	const handleSubmit = async (event) => {
		event.preventDefault();
		setError(null);
		setSending(true);
		try {
			const response = await forgotPassword(email.trim());
			setSent(response.message);
		} catch (err) {
			setError(err.message);
		} finally {
			setSending(false);
		}
	};

	const backToSignIn = (
		<Typography variant="body2" color="text.secondary">
			Remembered it?{' '}
			<Link component={RouterLink} to="/login">
				Sign in
			</Link>
		</Typography>
	);

	if (sent) {
		return (
			<AuthCard title="Check your email">
				<Alert severity="success">{sent}</Alert>
				{backToSignIn}
			</AuthCard>
		);
	}

	return (
		<AuthCard title="Reset your password" onSubmit={handleSubmit}>
			<Typography color="text.secondary">
				Enter your account's email and we'll send you a link to choose a new password.
			</Typography>

			{error && <Alert severity="error">{error}</Alert>}

			<TextField
				label="Email"
				type="email"
				autoComplete="email"
				value={email}
				onChange={(event) => setEmail(event.target.value)}
				required
				autoFocus
				fullWidth
			/>

			<Button type="submit" variant="contained" disabled={sending || email.trim() === ''}>
				Send reset link
			</Button>

			{backToSignIn}
		</AuthCard>
	);
}
