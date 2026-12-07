/**
 * @fileoverview The admin list of accounts, with a switch per account that
 * grants or revokes the Admin role.
 *
 * The API keeps at least one admin, so the only admin's switch is disabled
 * here rather than offered and refused. Removing your own admin access asks
 * for confirmation first, because only another admin can give it back; once
 * it's done the sign-in state is refreshed and RequireAdmin leaves the page.
 */

import {
	Alert,
	Box,
	Button,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogContentText,
	DialogTitle,
	List,
	ListItem,
	ListItemText,
	Switch,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import LoadError from '../../../shared/components/LoadError';
import { useAuth } from '../../auth/index.js';
import { getUsers, setAdmin } from '../api/adminService';

export default function AdminUsers() {
	const { user: me, refreshUser } = useAuth();
	const [users, setUsers] = useState(null);
	const [loadError, setLoadError] = useState(null);
	const [pendingId, setPendingId] = useState(null);
	const [error, setError] = useState(null);
	const [confirmingSelf, setConfirmingSelf] = useState(null);

	const load = useCallback(() => {
		setLoadError(null);
		getUsers()
			.then((response) => setUsers(response.data))
			.catch((err) => setLoadError(err.message));
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	if (loadError) {
		return <LoadError title="Couldn't load accounts" message={loadError} onRetry={load} />;
	}

	if (!users) {
		return <CircularProgress size={24} aria-label="Loading accounts…" />;
	}

	const adminCount = users.filter((u) => u.isAdmin).length;
	const isMe = (account) => account.email === me?.email;

	const apply = async (account, isAdmin) => {
		setError(null);
		setPendingId(account.id);
		try {
			const response = await setAdmin(account.id, isAdmin);
			setUsers((current) =>
				current.map((u) => (u.id === account.id ? { ...u, isAdmin: response.data.isAdmin } : u))
			);
			if (isMe(account)) await refreshUser();
		} catch (err) {
			setError(err.message);
		} finally {
			setPendingId(null);
		}
	};

	const handleToggle = (account) => (event) => {
		const isAdmin = event.target.checked;
		if (!isAdmin && isMe(account)) {
			setConfirmingSelf(account);
			return;
		}
		apply(account, isAdmin);
	};

	return (
		<Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
			{error && (
				<Alert severity="error" onClose={() => setError(null)}>
					{error}
				</Alert>
			)}

			<List disablePadding aria-label="Accounts">
				{users.map((account) => {
					const onlyAdmin = account.isAdmin && adminCount === 1;
					const secondary = [
						isMe(account) && 'You',
						onlyAdmin && 'The only admin, so this stays on',
					]
						.filter(Boolean)
						.join(' · ');

					return (
						<ListItem
							key={account.id}
							divider
							secondaryAction={
								<Switch
									edge="end"
									checked={account.isAdmin}
									onChange={handleToggle(account)}
									disabled={onlyAdmin || pendingId !== null}
									/*
									 * role="switch" so screen readers announce on/off rather than
									 * a checkbox (MUI 6's Switch renders a plain checkbox input).
									 */
									inputProps={{ role: 'switch', 'aria-label': `Admin: ${account.email}` }}
								/>
							}
						>
							<ListItemText
								primary={account.email}
								secondary={secondary || null}
								slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }}
								sx={{ pr: 4 }}
							/>
						</ListItem>
					);
				})}
			</List>

			<Dialog open={confirmingSelf !== null} onClose={() => setConfirmingSelf(null)}>
				<DialogTitle>Remove your own admin access?</DialogTitle>
				<DialogContent>
					<DialogContentText>
						You'll lose access to this settings page right away. Only another admin can give it
						back.
					</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirmingSelf(null)}>Cancel</Button>
					<Button
						color="error"
						onClick={() => {
							const account = confirmingSelf;
							setConfirmingSelf(null);
							apply(account, false);
						}}
					>
						Remove
					</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}
