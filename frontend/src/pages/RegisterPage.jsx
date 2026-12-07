/**
 * @file RegisterPage.jsx
 * @description Create-account page at /register. A new account is signed in
 * straight away. The password rule matches the API's (Program.cs).
 */

import { AuthForm, useAuth } from '../features/auth/index.js';

export default function RegisterPage() {
	const { register } = useAuth();

	return (
		<AuthForm
			title="Create your account"
			submitLabel="Create account"
			passwordAutoComplete="new-password"
			passwordHelp="At least 8 characters."
			onSubmit={register}
			alternative={{ prompt: 'Already have an account?', label: 'Sign in', to: '/login' }}
		/>
	);
}
