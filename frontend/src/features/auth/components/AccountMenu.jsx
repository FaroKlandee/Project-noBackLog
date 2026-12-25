/**
 * @fileoverview The signed-in user's menu: an avatar button that opens a menu
 * showing their email, a "Settings" link for admins, "Change password"
 * and "Delete account" (dialogs), and a "Sign out" item.
 * Placed at the right of each page's header.
 */

import { Avatar, Box, Divider, IconButton, Menu, MenuItem, Typography } from '@mui/material';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { useAuth } from '../useAuth';
import ChangePasswordDialog from './ChangePasswordDialog';
import DeleteAccountDialog from './DeleteAccountDialog';

export default function AccountMenu() {
	const { user, signOut } = useAuth();
	const [anchor, setAnchor] = useState(null);
	const [changingPassword, setChangingPassword] = useState(false);
	const [deletingAccount, setDeletingAccount] = useState(false);

	if (!user) return null;

	const close = () => setAnchor(null);

	return (
		<>
			<IconButton
				aria-label="Account"
				aria-haspopup="menu"
				aria-expanded={anchor ? 'true' : undefined}
				onClick={(event) => setAnchor(event.currentTarget)}
				size="small"
			>
				<Avatar sx={{ width: 32, height: 32, fontSize: '0.9rem' }}>
					{user.email.charAt(0).toUpperCase()}
				</Avatar>
			</IconButton>
			<Menu
				anchorEl={anchor}
				open={anchor !== null}
				onClose={close}
				anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
				transformOrigin={{ vertical: 'top', horizontal: 'right' }}
			>
				{/*
				 * Plain text, not a disabled MenuItem: a disabled item is dimmed to
				 * near-unreadable, and it isn't something to choose anyway.
				 */}
				<Box sx={{ px: 2, pt: 0.5, pb: 1 }}>
					<Typography variant="caption" color="text.secondary">
						Signed in as
					</Typography>
					<Typography variant="body2">{user.email}</Typography>
				</Box>
				<Divider />
				{user.isAdmin && (
					<MenuItem component={RouterLink} to="/settings" onClick={close}>
						Settings
					</MenuItem>
				)}
				<MenuItem
					onClick={() => {
						close();
						setChangingPassword(true);
					}}
				>
					Change password
				</MenuItem>
				<MenuItem
					onClick={() => {
						close();
						setDeletingAccount(true);
					}}
				>
					Delete account
				</MenuItem>
				<MenuItem
					onClick={() => {
						close();
						signOut();
					}}
				>
					Sign out
				</MenuItem>
			</Menu>
			<ChangePasswordDialog open={changingPassword} onClose={() => setChangingPassword(false)} />
			<DeleteAccountDialog open={deletingAccount} onClose={() => setDeletingAccount(false)} />
		</>
	);
}
