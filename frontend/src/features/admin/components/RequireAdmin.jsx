/**
 * @fileoverview Layout route that only renders its child routes for an admin.
 *
 * Sits inside RequireAuth, so the user is already signed in here. A signed-in
 * user who isn't an admin is sent to the boards list: the API would refuse
 * them anyway (403), so there's nothing on the page for them. That includes
 * an admin who has just removed their own admin access.
 */

import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../../auth/index.js';

export default function RequireAdmin() {
	const { user } = useAuth();

	if (!user?.isAdmin) {
		return <Navigate to="/boards" replace />;
	}

	return <Outlet />;
}
