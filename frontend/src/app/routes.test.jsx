/**
 * @fileoverview Tests for the app's route table (`routes.jsx`): the site root
 * redirects to the boards list, and an unknown URL gets the not-found page
 * rather than React Router's developer error screen.
 *
 * The real `routes` array is mounted in a memory router, against an MSW
 * stand-in for the backend (see src/test/server.js).
 */

import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { apiUrl } from '../test/apiUrl';
import { renderWithTheme } from '../test/render';
import { server } from '../test/server';
import { routes } from './routes';

/** Mount the app's routes at `path`; returns the router to read its location. */
function renderAt(path) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	const view = renderWithTheme(<RouterProvider router={router} />);
	return { ...view, router };
}

beforeEach(() => {
	server.use(
		http.get(apiUrl('/api/boards/'), () =>
			HttpResponse.json({ data: [{ id: 1, name: 'Sprint 1' }] })
		)
	);
});

describe('routes', () => {
	it('redirects the site root to the boards list', async () => {
		const { router } = renderAt('/');

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});

	it('shows the not-found page for an unknown URL', () => {
		renderAt('/no/such/page');

		expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Go to boards' })).toHaveAttribute('href', '/boards');
	});

	it('takes the not-found page back to the boards list', async () => {
		const { user, router } = renderAt('/nowhere');

		await user.click(screen.getByRole('link', { name: 'Go to boards' }));

		expect(await screen.findByRole('link', { name: 'Sprint 1' })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe('/boards');
	});
});
