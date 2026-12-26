/**
 * @fileoverview Render helper for component tests.
 *
 * Components style themselves through `sx` callbacks that read the app's
 * custom palette tokens (`background.surface`, `border.hover`,
 * `border.active`). MUI's default theme doesn't define those, so a component
 * rendered without the app theme crashes before any assertion runs. Every
 * component test renders through `renderWithTheme` instead of plain `render`.
 *
 * It also provides a signed-in AuthContext (TEST_USER), so components that
 * read `useAuth` — the account menu in page headers — render without the
 * real AuthProvider and its `/api/auth/me` request. Tests of the sign-in flow
 * mount `routes`, whose own AuthProvider takes precedence.
 */

import { ThemeProvider } from '@mui/material';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import theme from '../app/theme';
import { AuthContext } from '../features/auth/index.js';

export const TEST_USER = { email: 'tester@example.com', isAdmin: false };

const SIGNED_IN = {
	status: 'signedIn',
	user: TEST_USER,
	signIn: async () => {},
	register: async () => {},
	signOut: async () => {},
	deleteAccount: async () => {},
	refreshUser: async () => {},
};

/** Wraps a tree in the app theme; also passed to `rerender` via `wrapper`. */
function ThemeWrapper({ children }) {
	return (
		<ThemeProvider theme={theme}>
			<AuthContext.Provider value={SIGNED_IN}>{children}</AuthContext.Provider>
		</ThemeProvider>
	);
}

/**
 * Render `ui` inside the app's ThemeProvider, with a fresh user-event session.
 *
 * The theme goes in as Testing Library's `wrapper` option, rather than being
 * wrapped around `ui` here, so a later `rerender(<X newProps />)` keeps the
 * theme too.
 *
 * `userEvent.setup()` is called once per render, as the user-event docs
 * recommend, so each test drives its own simulated keyboard/pointer state.
 * `delay: null` skips the timer tick user-event otherwise waits between
 * keystrokes — the same events still fire, in the same order; it roughly
 * halved CardEditDialog's run time, where most tests type into fields.
 *
 * @param {JSX.Element} ui - The element under test.
 * @returns {import('@testing-library/react').RenderResult & {
 *   user: import('@testing-library/user-event').UserEvent
 * }} Testing Library's render result plus a `user` to drive interactions.
 */
export function renderWithTheme(ui) {
	return {
		user: userEvent.setup({ delay: null }),
		...render(ui, { wrapper: ThemeWrapper }),
	};
}
