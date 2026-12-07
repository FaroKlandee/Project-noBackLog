/**
 * @file LoginPage.jsx
 * @description Sign-in page at /login. RequireAuth sends signed-out users
 * here; signing in returns them to the page they asked for.
 */

import { AuthForm, useAuth } from '../features/auth/index.js';

export default function LoginPage() {
	const { signIn } = useAuth();

	return (
		<AuthForm
			title="Sign in"
			submitLabel="Sign in"
			passwordAutoComplete="current-password"
			onSubmit={signIn}
			alternative={{ prompt: 'No account yet?', label: 'Create one', to: '/register' }}
		/>
	);
}
