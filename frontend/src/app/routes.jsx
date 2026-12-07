/**
 * @file routes.jsx
 * @description Client-side route configuration for the nobacklog application.
 *
 * Uses React Router v7's `createBrowserRouter` (HTML5 History API) to define
 * clean URL routes without hash fragments. The exported `router` instance is
 * consumed by `<RouterProvider>` in main.jsx.
 *
 * Route map:
 *   /                   → redirect to /boards
 *   /boards             → BoardsPage      (boards listing / dashboard)
 *   /boards/:boardId    → BoardDetailPage (single board with lists & cards)
 *   anything else       → NotFoundPage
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
import { Navigate, createBrowserRouter } from 'react-router';
import { BoardDetailPage, BoardsPage, NotFoundPage } from '../pages/index';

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
		/*
		 * The site root has no page of its own; the boards list is the home
		 * page. `replace` keeps "/" out of history, so Back doesn't bounce.
		 */
		path: '/',
		element: <Navigate to="/boards" replace />,
	},
	{
		/*
		 * Route 1 — Boards list page.
		 * Matches the exact path "/boards" and renders the full board grid.
		 */
		path: '/boards',
		element: <BoardsPage />,
	},
	{
		/*
		 * Route 2 — Board detail page.
		 * Matches "/boards/<id>" where `:boardId` is a named dynamic segment.
		 * Example: "/boards/7" → boardId = "7" (string) inside BoardDetailPage.
		 */
		path: '/boards/:boardId',
		element: <BoardDetailPage />,
	},
	{
		/*
		 * Catch-all — any URL the routes above don't match. Without it React
		 * Router shows its developer error screen.
		 */
		path: '*',
		element: <NotFoundPage />,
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
