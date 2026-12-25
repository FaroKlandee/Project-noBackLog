/**
 * @fileoverview The signed-in user's delete-account dialog, opened from the
 * account menu. Says how many boards go with the account and needs the
 * password; the server's refusal (wrong password, or the only admin) shows
 * above the field. Once deleted, the user is signed out and RequireAuth takes
 * them to the sign-in page, which confirms it.
 */

import {
	Alert,
	Button,
	Dialog,
	DialogActions,
	DialogContent,
	DialogContentText,
	DialogTitle,
	Stack,
	TextField,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { boardsLost } from '../../../shared/boardsLost';
import { getAllBoards } from '../../boards/index.js';
import { useAuth } from '../useAuth';

/**
 * @param {Object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 */
export default function DeleteAccountDialog({ open, onClose }) {
	const { deleteAccount } = useAuth();
	const [password, setPassword] = useState('');
	const [boardCount, setBoardCount] = useState(null);
	const [deleting, setDeleting] = useState(false);
	const [error, setError] = useState(null);

	useEffect(() => {
		if (!open) return undefined;
		let cancelled = false;
		getAllBoards()
			.then((response) => {
				if (!cancelled) setBoardCount(response.data.length);
			})
			.catch(() => {
				/* The warning then says "all your boards" without a number. */
			});
		return () => {
			cancelled = true;
		};
	}, [open]);

	const reset = () => {
		setPassword('');
		setBoardCount(null);
		setError(null);
	};

	const handleSubmit = async (event) => {
		event.preventDefault();
		setError(null);
		setDeleting(true);
		try {
			await deleteAccount(password);
		} catch (err) {
			setError(err.message);
			setDeleting(false);
		}
	};

	return (
		<Dialog
			open={open}
			onClose={deleting ? undefined : onClose}
			TransitionProps={{ onExited: reset }}
			fullWidth
			maxWidth="xs"
			PaperProps={{ component: 'form', onSubmit: handleSubmit, noValidate: true }}
		>
			<DialogTitle>Delete your account?</DialogTitle>
			<DialogContent>
				<Stack spacing={2}>
					<DialogContentText>
						This deletes your account{boardsLost(boardCount, 'your')}. It can't be undone.
					</DialogContentText>
					{error && <Alert severity="error">{error}</Alert>}
					<TextField
						label="Password"
						type="password"
						autoComplete="current-password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						required
						autoFocus
						fullWidth
					/>
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={deleting}>
					Cancel
				</Button>
				<Button
					type="submit"
					variant="contained"
					color="error"
					disabled={deleting || password === ''}
				>
					Delete account
				</Button>
			</DialogActions>
		</Dialog>
	);
}
