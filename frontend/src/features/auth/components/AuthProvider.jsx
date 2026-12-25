/**
 * @fileoverview Who is signed in, for the whole app.
 *
 * On mount it asks the API (`GET /api/auth/me`) whether the browser's cookie
 * is still a valid session. Until that answer arrives `status` is 'loading',
 * so RequireAuth waits rather than flashing the sign-in page at a user who is
 * in fact signed in.
 *
 * Any 401 from any request afterwards (an expired or revoked session) marks
 * the user signed out through api.js's `onUnauthorized`, and RequireAuth then
 * redirects to /login.
 */

import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { onUnauthorized } from '../../../shared/api/api';
import * as authService from '../api/authService';

/**
 * @typedef {Object} AuthValue
 * @property {'loading'|'signedIn'|'signedOut'} status
 * @property {{ email: string, isAdmin: boolean } | null} user
 * @property {(email: string, password: string) => Promise<void>} signIn
 * @property {(email: string, password: string, invite?: string|null) => Promise<void>} register
 * @property {() => Promise<void>} signOut
 * @property {(password: string) => Promise<void>} deleteAccount - Deletes the
 *   account and its boards, then signs out.
 * @property {string|null} signedOutNotice - Shown on the sign-in page after
 *   deleteAccount; null otherwise.
 * @property {() => Promise<void>} refreshUser - Re-reads the signed-in user,
 *   e.g. after an admin changes their own Admin role.
 */

/** @type {import('react').Context<AuthValue | null>} */
export const AuthContext = createContext(null);

export default function AuthProvider({ children }) {
	const [user, setUser] = useState(null);
	const [status, setStatus] = useState('loading');
	const [signedOutNotice, setSignedOutNotice] = useState(null);

	useEffect(() => {
		let cancelled = false;

		authService
			.getCurrentUser()
			.then((response) => {
				if (cancelled) return;
				setUser(response.data);
				setStatus('signedIn');
			})
			.catch(() => {
				/*
				 * Signed out, or the API is unreachable. Either way there is no
				 * session to use; the sign-in page shows the real error if the
				 * API is down when the user tries.
				 */
				if (cancelled) return;
				setUser(null);
				setStatus('signedOut');
			});

		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(
		() =>
			onUnauthorized(() => {
				setUser(null);
				setStatus('signedOut');
			}),
		[]
	);

	const signIn = useCallback(async (email, password) => {
		const response = await authService.login(email, password);
		setSignedOutNotice(null);
		setUser(response.data);
		setStatus('signedIn');
	}, []);

	const register = useCallback(async (email, password, invite) => {
		const response = await authService.register(email, password, invite);
		setSignedOutNotice(null);
		setUser(response.data);
		setStatus('signedIn');
	}, []);

	const signOut = useCallback(async () => {
		/*
		 * Signed out locally even if the request fails: the user asked to leave,
		 * and an unreachable API shouldn't keep them on the board.
		 */
		try {
			await authService.logout();
		} catch {
			/* Nothing to show: the local sign-out below is what the user sees. */
		}
		setUser(null);
		setStatus('signedOut');
	}, []);

	const deleteAccount = useCallback(async (password) => {
		const response = await authService.deleteAccount(password);
		setSignedOutNotice(response.message);
		setUser(null);
		setStatus('signedOut');
	}, []);

	const refreshUser = useCallback(async () => {
		/* A 401 here is handled like any other: onUnauthorized signs the user out. */
		const response = await authService.getCurrentUser();
		setUser(response.data);
	}, []);

	const value = useMemo(
		() => ({
			status,
			user,
			signIn,
			register,
			signOut,
			deleteAccount,
			signedOutNotice,
			refreshUser,
		}),
		[status, user, signIn, register, signOut, deleteAccount, signedOutNotice, refreshUser]
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
