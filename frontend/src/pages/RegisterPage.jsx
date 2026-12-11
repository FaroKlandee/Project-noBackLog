/**
 * @file RegisterPage.jsx
 * @description Create-account page at /register. A new account is signed in
 * straight away. The password rule matches the API's (Program.cs).
 *
 * Who may register is the sign-up policy an admin sets (GET /api/auth/sign-up):
 * - Open: the form, as for anyone.
 * - Invite-only: the form only with a usable invite link (/register?invite=…),
 *   with the invited email filled in; otherwise a message saying to ask an admin.
 * - Closed: a message instead of the form.
 *
 * If the check itself fails the form is shown anyway: the API enforces the
 * policy on register, and its refusal appears above the form like any error.
 *
 * An invite link opened while someone is already signed in (say, the admin
 * who made it, testing it) doesn't skip to that account's boards: it says
 * who is signed in and who the invite is for, and offers to sign out and
 * carry on with the form.
 */

import { Box, Button, CircularProgress, Link, Paper, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { Navigate, Link as RouterLink, useSearchParams } from 'react-router';
import { AuthCard, AuthForm, getSignUpStatus, useAuth } from '../features/auth/index.js';

/** A short message in place of the form, with the way to sign in instead. */
function SignUpUnavailable({ title, message }) {
	return (
		<Box
			component="main"
			sx={{ display: 'flex', justifyContent: 'center', px: 2, py: { xs: 6, sm: 10 } }}
		>
			<Paper
				component="section"
				aria-labelledby="sign-up-unavailable"
				sx={{
					width: '100%',
					maxWidth: 400,
					p: 4,
					display: 'flex',
					flexDirection: 'column',
					gap: 2,
				}}
			>
				<Typography id="sign-up-unavailable" variant="h5" component="h1" sx={{ fontWeight: 600 }}>
					{title}
				</Typography>
				<Typography color="text.secondary">{message}</Typography>
				<Typography variant="body2" color="text.secondary">
					Already have an account?{' '}
					<Link component={RouterLink} to="/login">
						Sign in
					</Link>
				</Typography>
			</Paper>
		</Box>
	);
}

/** An invite link opened while signed in as someone else. */
function SignedInForInvite({ signedInAs, invitedEmail, onSignOut }) {
	const [signingOut, setSigningOut] = useState(false);

	return (
		<AuthCard title="You're already signed in">
			<Typography color="text.secondary">
				You're signed in as <strong>{signedInAs}</strong>. This invite is for{' '}
				<strong>{invitedEmail}</strong>.
			</Typography>
			<Typography color="text.secondary">
				Sign out to create the invited account in this browser, or send the link to them to open
				themselves.
			</Typography>
			<Button
				variant="contained"
				disabled={signingOut}
				onClick={() => {
					setSigningOut(true);
					onSignOut();
				}}
			>
				Sign out and continue
			</Button>
			<Button component={RouterLink} to="/boards">
				Back to your boards
			</Button>
		</AuthCard>
	);
}

export default function RegisterPage() {
	const { register, signOut, user, status: authStatus } = useAuth();
	/* Set once this page creates the account, so the signed-in notice doesn't flash before leaving. */
	const registeredHere = useRef(false);
	const [searchParams] = useSearchParams();
	const invite = searchParams.get('invite');
	const [signUp, setSignUp] = useState(null);

	useEffect(() => {
		let current = true;
		getSignUpStatus(invite)
			.then((response) => current && setSignUp(response.data))
			.catch(() => current && setSignUp({ mode: 'Open', invite: null }));
		return () => {
			current = false;
		};
	}, [invite]);

	/* With an invite, wait for the session check too, so a signed-in visitor never sees the form first. */
	if (!signUp || (invite && authStatus === 'loading')) {
		return (
			<Box component="main" sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
				<CircularProgress aria-label="Loading…" />
			</Box>
		);
	}

	const invitedEmail = signUp.invite?.email;
	const usable = signUp.mode === 'Open' || (signUp.mode === 'InviteOnly' && invitedEmail);

	if (invitedEmail && authStatus === 'signedIn' && !registeredHere.current) {
		return (
			<SignedInForInvite signedInAs={user?.email} invitedEmail={invitedEmail} onSignOut={signOut} />
		);
	}

	if (!usable) {
		if (authStatus === 'signedIn') return <Navigate to="/boards" replace />;

		if (signUp.mode === 'Closed') {
			return (
				<SignUpUnavailable
					title="Sign-up is closed"
					message="New accounts aren't being created right now."
				/>
			);
		}
		return (
			<SignUpUnavailable
				title="Sign-up is by invitation"
				message={
					invite
						? 'This invite link is invalid, used or expired. Ask an admin for a new one.'
						: 'Ask an admin for an invite link to create an account.'
				}
			/>
		);
	}

	return (
		<AuthForm
			title="Create your account"
			submitLabel="Create account"
			passwordAutoComplete="new-password"
			passwordHelp="At least 8 characters."
			initialEmail={invitedEmail ?? ''}
			notice={invitedEmail ? `You've been invited as ${invitedEmail}.` : undefined}
			onSubmit={(email, password) => {
				registeredHere.current = true;
				return register(email, password, invitedEmail ? invite : null).catch((err) => {
					registeredHere.current = false;
					throw err;
				});
			}}
			alternative={{ prompt: 'Already have an account?', label: 'Sign in', to: '/login' }}
		/>
	);
}
