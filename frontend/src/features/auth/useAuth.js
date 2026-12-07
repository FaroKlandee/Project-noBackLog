import { useContext } from 'react';
import { AuthContext } from './components/AuthProvider';

/**
 * The current sign-in state and actions (see AuthProvider's AuthValue).
 *
 * @returns {import('./components/AuthProvider').AuthValue}
 * @throws {Error} When rendered outside an AuthProvider.
 */
export function useAuth() {
	const value = useContext(AuthContext);
	if (value === null) {
		throw new Error('useAuth must be used inside an AuthProvider.');
	}
	return value;
}
