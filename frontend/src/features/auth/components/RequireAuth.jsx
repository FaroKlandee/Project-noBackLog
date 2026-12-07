/**
 * @fileoverview Layout route that only renders its child routes for a
 * signed-in user.
 *
 * While AuthProvider is still checking the session it shows a spinner. A
 * signed-out user is sent to /login, with the page they asked for kept in
 * the navigation state so signing in returns them to it.
 */

import { Box, CircularProgress } from '@mui/material';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../useAuth';

export default function RequireAuth() {
	const { status } = useAuth();
	const location = useLocation();

	if (status === 'loading') {
		return (
			<Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
				<CircularProgress aria-label="Checking your session…" />
			</Box>
		);
	}

	if (status === 'signedOut') {
		return <Navigate to="/login" replace state={{ from: location }} />;
	}

	return <Outlet />;
}
