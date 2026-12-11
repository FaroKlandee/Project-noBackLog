/**
 * @file LoginPage.jsx
 * @description Sign-in page at /login. RequireAuth sends signed-out users
 * here; signing in returns them to the page they asked for.
 *
 * Links to /forgot-password, and shows a note passed in navigation state
 * (`state.notice`), e.g. "Password changed. Sign in with your new password."
 * after a reset.
 */

import { useLocation } from 'react-router';
import { AuthForm, useAuth } from '../features/auth/index.js';

export default function LoginPage() {
	const { signIn } = useAuth();
	const location = useLocation();

	return (
		<AuthForm
			title="Sign in"
			submitLabel="Sign in"
			passwordAutoComplete="current-password"
			onSubmit={signIn}
			notice={location.state?.notice}
			passwordLink={{ label: 'Forgot password?', to: '/forgot-password' }}
			alternative={{ prompt: 'No account yet?', label: 'Create one', to: '/register' }}
		/>
	);
}
