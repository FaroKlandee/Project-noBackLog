/**
 * @fileoverview Barrel export file for the pages layer.
 *
 * Re-exports every page component so that the rest of the application
 * (e.g. routes.jsx) can import from a single stable path rather than
 * reaching into individual page files:
 *
 *   import { BoardsPage, BoardDetailPage } from '../pages';
 *
 * Pages exported:
 *   BoardsPage      – Boards listing view, rendered at /boards.
 *   BoardDetailPage – Single-board detail view (lists + cards), rendered at
 *                     /boards/:boardId. Uses useLists and useBoardDetails.
 *   NotFoundPage    – Shown for any URL no other route matches.
 *   LoginPage / RegisterPage – Sign-in and create-account pages.
 *   SettingsPage    – Admin-only settings, rendered at /settings.
 *   ForgotPasswordPage / ResetPasswordPage – Ask for a reset link, and use it.
 */

export { default as BoardsPage } from './BoardsPage';
export { default as BoardDetailPage } from './BoardDetailPage';
export { default as NotFoundPage } from './NotFoundPage';
export { default as LoginPage } from './LoginPage';
export { default as RegisterPage } from './RegisterPage';
export { default as SettingsPage } from './SettingsPage';
export { default as ForgotPasswordPage } from './ForgotPasswordPage';
export { default as ResetPasswordPage } from './ResetPasswordPage';
