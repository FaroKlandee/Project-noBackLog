/**
 * @fileoverview The email-and-password form behind the sign-in and
 * create-account pages.
 *
 * Calls `onSubmit(email, password)` and, once it resolves, returns the user
 * to the page RequireAuth sent them away from (or /boards). A rejection's
 * message — the API's own, e.g. "Email or password is incorrect." — is shown
 * above the form, and the fields keep what was typed.
 *
 * A user who is already signed in never sees the form: they go straight on.
 */

import { Alert, Box, Button, Link, Paper, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Navigate, Link as RouterLink, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../useAuth';

/**
 * @param {Object} props
 * @param {string} props.title - Page heading, e.g. "Sign in".
 * @param {string} props.submitLabel - Submit button text.
 * @param {'current-password'|'new-password'} props.passwordAutoComplete -
 *   Lets password managers offer a saved password or suggest a new one.
 * @param {string} [props.passwordHelp] - Hint under the password field.
 * @param {(email: string, password: string) => Promise<void>} props.onSubmit
 * @param {{ prompt: string, label: string, to: string }} props.alternative -
 *   The link to the other page ("No account yet? Create one").
 * @param {string} [props.initialEmail] - Starting value of the email field
 *   (an invite's address).
 * @param {import('react').ReactNode} [props.notice] - Shown under the heading.
 * @param {{ label: string, to: string }} [props.passwordLink] - A link under
 *   the password field ("Forgot password?").
 */
export default function AuthForm({
	title,
	submitLabel,
	passwordAutoComplete,
	passwordHelp,
	onSubmit,
	alternative,
	initialEmail = '',
	notice,
	passwordLink,
}) {
	const { status } = useAuth();
	const location = useLocation();
	const navigate = useNavigate();
	const [email, setEmail] = useState(initialEmail);
	const [password, setPassword] = useState('');
	const [error, setError] = useState(null);
	const [submitting, setSubmitting] = useState(false);

	const destination = location.state?.from?.pathname
		? `${location.state.from.pathname}${location.state.from.search ?? ''}`
		: '/boards';

	if (status === 'signedIn' && !submitting) {
		return <Navigate to={destination} replace />;
	}

	const handleSubmit = async (event) => {
		event.preventDefault();
		setError(null);
		setSubmitting(true);
		try {
			await onSubmit(email.trim(), password);
			navigate(destination, { replace: true });
		} catch (err) {
			setError(err.message);
			setSubmitting(false);
		}
	};

	return (
		<Box
			component="main"
			sx={{ display: 'flex', justifyContent: 'center', px: 2, py: { xs: 6, sm: 10 } }}
		>
			<Paper
				component="form"
				onSubmit={handleSubmit}
				noValidate
				aria-labelledby="auth-title"
				sx={{
					width: '100%',
					maxWidth: 400,
					p: 4,
					display: 'flex',
					flexDirection: 'column',
					gap: 2,
				}}
			>
				<Typography id="auth-title" variant="h5" component="h1" sx={{ fontWeight: 600 }}>
					{title}
				</Typography>

				{notice && <Alert severity="info">{notice}</Alert>}

				{error && <Alert severity="error">{error}</Alert>}

				<TextField
					label="Email"
					type="email"
					autoComplete="email"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					required
					autoFocus={!initialEmail}
					fullWidth
				/>
				<TextField
					label="Password"
					type="password"
					autoComplete={passwordAutoComplete}
					value={password}
					onChange={(event) => setPassword(event.target.value)}
					helperText={passwordHelp}
					required
					autoFocus={Boolean(initialEmail)}
					fullWidth
				/>
				{passwordLink && (
					<Link
						component={RouterLink}
						to={passwordLink.to}
						variant="body2"
						sx={{ alignSelf: 'flex-end', mt: -1 }}
					>
						{passwordLink.label}
					</Link>
				)}

				<Button
					type="submit"
					variant="contained"
					disabled={submitting || email.trim() === '' || password === ''}
				>
					{submitLabel}
				</Button>

				<Typography variant="body2" color="text.secondary">
					{alternative.prompt}{' '}
					<Link component={RouterLink} to={alternative.to} state={location.state}>
						{alternative.label}
					</Link>
				</Typography>
			</Paper>
		</Box>
	);
}
