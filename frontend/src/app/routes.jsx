/**
 * @file routes.jsx
 * @description Client-side route configuration for the nobacklog application.
 *
 * Uses React Router v7's `createBrowserRouter` (HTML5 History API) to define
 * clean URL routes without hash fragments. The exported `router` instance is
 * consumed by `<RouterProvider>` in main.jsx.
 *
 * Route map:
 *   /login              → LoginPage       (signed out only)
 *   /register           → RegisterPage    (signed out only)
 *   /forgot-password    → ForgotPasswordPage (ask for a reset link)
 *   /reset-password     → ResetPasswordPage  (choose a new password from the link)
 *   /                   → redirect to /boards          ┐
 *   /boards             → BoardsPage      (listing)    ├ signed in only (RequireAuth)
 *   /boards/:boardId    → BoardDetailPage (one board)  ┘
 *   /settings           → SettingsPage    (signed in, and admins only: RequireAdmin)
 *   anything else       → NotFoundPage
 *
 * Every route sits under one root route that renders AuthProvider, so the
 * sign-in state is available on every page, and tests that mount `routes`
 * get the same provider as the app.
 */

/*
 * Imports
 * ───────────────────────────────────────────────────────────────────────────
 * createBrowserRouter – React Router factory that builds a data router backed
 *                       by the HTML5 History API (pushState / popState).
 * Navigate            – Redirects on render; used to send / to /boards.
 * BoardsPage          – Page component rendered at /boards.
 * BoardDetailPage     – Page component rendered at /boards/:boardId.
 * NotFoundPage        – Page component for every unmatched URL.
 */
import { Navigate, Outlet, createBrowserRouter } from 'react-router';
import { RequireAdmin } from '../features/admin/index.js';
import { AuthProvider, RequireAuth } from '../features/auth/index.js';
import {
	BoardDetailPage,
	BoardsPage,
	ForgotPasswordPage,
	LoginPage,
	NotFoundPage,
	RegisterPage,
	ResetPasswordPage,
	SettingsPage,
} from '../pages/index';

/**
 * @constant {import('react-router').RouteObject[]} routes
 *
 * The application's route table. Each route object maps a URL pattern to a
 * page component:
 *
 *   path  — URL pattern; segments prefixed with `:` are dynamic parameters
 *            captured by useParams() inside the rendered component.
 *   element — JSX element to render when the URL matches `path`.
 *
 * Exported separately from `router` so tests can mount the same table in a
 * memory router.
 */
const routes = [
	{
		/* Root layout: provides the sign-in state to every page below. */
		element: (
			<AuthProvider>
				<Outlet />
			</AuthProvider>
		),
		children: [
			{ path: '/login', element: <LoginPage /> },
			{ path: '/register', element: <RegisterPage /> },
			{ path: '/forgot-password', element: <ForgotPasswordPage /> },
			{ path: '/reset-password', element: <ResetPasswordPage /> },
			{
				/*
				 * Signed-in pages. RequireAuth sends a signed-out visitor to
				 * /login and remembers where they were going.
				 */
				element: <RequireAuth />,
				children: [
					{
						/*
						 * The site root has no page of its own; the boards list is the
						 * home page. `replace` keeps "/" out of history, so Back doesn't
						 * bounce.
						 */
						path: '/',
						element: <Navigate to="/boards" replace />,
					},
					{
						/* Boards list page. */
						path: '/boards',
						element: <BoardsPage />,
					},
					{
						/*
						 * Board detail page. `:boardId` is read with useParams() inside
						 * BoardDetailPage, e.g. "/boards/7" → boardId = "7".
						 */
						path: '/boards/:boardId',
						element: <BoardDetailPage />,
					},
					{
						/*
						 * Admin-only. A signed-in user who isn't an admin is sent to
						 * /boards; the API refuses their admin requests anyway.
						 */
						element: <RequireAdmin />,
						children: [{ path: '/settings', element: <SettingsPage /> }],
					},
				],
			},
			{
				/*
				 * Catch-all — any URL the routes above don't match. Without it React
				 * Router shows its developer error screen. Outside RequireAuth, so a
				 * mistyped URL says "not found" rather than asking to sign in.
				 */
				path: '*',
				element: <NotFoundPage />,
			},
		],
	},
];

/**
 * @constant {import('react-router').Router} router
 *
 * The application's single router instance, backed by the History API.
 */
const router = createBrowserRouter(routes);

/*
 * Export
 * ───────────────────────────────────────────────────────────────────────────
 * Named exports so the consumer (main.jsx) imports with an explicit,
 * self-documenting name: `import { router } from './routes'`. `routes` is
 * for tests.
 */
export { router, routes };
