/**
 * @fileoverview The admin list of accounts, with a switch per account that
 * grants or revokes the Admin role and a button that removes the account.
 *
 * The API keeps at least one admin, so the only admin's switch is disabled
 * here rather than offered and refused. Removing your own admin access asks
 * for confirmation first, because only another admin can give it back; once
 * it's done the sign-in state is refreshed and RequireAdmin leaves the page.
 *
 * Removing an account always asks first, saying how many boards go with it.
 * Your own has no button here: "Delete account" in the account menu does
 * that, and asks for your password.
 */

import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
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
	IconButton,
	List,
	ListItem,
	ListItemText,
	Switch,
	Tooltip,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { boardsLost } from '../../../shared/boardsLost';
import LoadError from '../../../shared/components/LoadError';
import { useAuth } from '../../auth/index.js';
import { deleteUser, getUsers, setAdmin } from '../api/adminService';

export default function AdminUsers() {
	const { user: me, refreshUser } = useAuth();
	const [users, setUsers] = useState(null);
	const [loadError, setLoadError] = useState(null);
	const [pendingId, setPendingId] = useState(null);
	const [error, setError] = useState(null);
	const [confirmingSelf, setConfirmingSelf] = useState(null);
	/* The account being removed stays set while its dialog closes, so the text doesn't vanish mid-animation. */
	const [removing, setRemoving] = useState(null);
	const [removeOpen, setRemoveOpen] = useState(false);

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

	const remove = async (account) => {
		setRemoveOpen(false);
		setError(null);
		setPendingId(account.id);
		try {
			await deleteUser(account.id);
			setUsers((current) => current.filter((u) => u.id !== account.id));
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
								<Box sx={{ display: 'flex', alignItems: 'center' }}>
									<Tooltip title="Admin">
										<Switch
											checked={account.isAdmin}
											onChange={handleToggle(account)}
											disabled={onlyAdmin || pendingId !== null}
											/*
											 * role="switch" so screen readers announce on/off rather than
											 * a checkbox (MUI 6's Switch renders a plain checkbox input).
											 */
											inputProps={{ role: 'switch', 'aria-label': `Admin: ${account.email}` }}
										/>
									</Tooltip>
									{/* Hidden, not left out, on your own row, so the switches line up. */}
									<Tooltip title="Remove account">
										<Box component="span" sx={{ visibility: isMe(account) ? 'hidden' : 'visible' }}>
											<IconButton
												edge="end"
												aria-label={`Remove ${account.email}`}
												onClick={() => {
													setRemoving(account);
													setRemoveOpen(true);
												}}
												disabled={pendingId !== null}
											>
												<DeleteOutlineIcon />
											</IconButton>
										</Box>
									</Tooltip>
								</Box>
							}
						>
							<ListItemText
								primary={account.email}
								secondary={secondary || null}
								slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }}
								sx={{ pr: 9 }}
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

			<Dialog open={removeOpen} onClose={() => setRemoveOpen(false)}>
				<DialogTitle sx={{ overflowWrap: 'anywhere' }}>Remove {removing?.email}?</DialogTitle>
				<DialogContent>
					<DialogContentText>
						This deletes their account{boardsLost(removing?.boardCount ?? null, 'their')}, and signs
						them out. It can't be undone.
					</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setRemoveOpen(false)}>Cancel</Button>
					<Button color="error" onClick={() => remove(removing)}>
						Remove account
					</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}
