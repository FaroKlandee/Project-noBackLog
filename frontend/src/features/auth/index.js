/* API service layer — /api/auth calls. */
export * from './api/authService';

/* Sign-in state — the provider, its context (for tests) and the hook. */
export { default as AuthProvider, AuthContext } from './components/AuthProvider';
export { useAuth } from './useAuth';

/* Components — the route guard, the shared sign-in form and the account menu. */
export { default as RequireAuth } from './components/RequireAuth';
export { default as AuthForm } from './components/AuthForm';
export { default as AccountMenu } from './components/AccountMenu';
