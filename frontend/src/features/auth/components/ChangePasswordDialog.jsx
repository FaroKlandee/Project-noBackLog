/**
 * @fileoverview The signed-in user's change-password dialog, opened from the
 * account menu. Needs the current password; the server's refusal (wrong
 * current password, or the length rule) shows above the fields. Afterwards
 * this session stays signed in and the account's other sessions are signed
 * out, which the confirmation says.
 */

import {
	Alert,
	Button,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Stack,
	TextField,
} from '@mui/material';
import { useState } from 'react';
import { changePassword } from '../api/authService';

/**
 * @param {Object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 */
export default function ChangePasswordDialog({ open, onClose }) {
	const [current, setCurrent] = useState('');
	const [next, setNext] = useState('');
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);
	const [done, setDone] = useState(null);

	const reset = () => {
		setCurrent('');
		setNext('');
		setError(null);
		setDone(null);
	};

	const handleSubmit = async (event) => {
		event.preventDefault();
		setError(null);
		setSaving(true);
		try {
			const response = await changePassword(current, next);
			setDone(response.message);
			setCurrent('');
			setNext('');
		} catch (err) {
			setError(err.message);
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog
			open={open}
			onClose={saving ? undefined : onClose}
			TransitionProps={{ onExited: reset }}
			fullWidth
			maxWidth="xs"
			PaperProps={{ component: 'form', onSubmit: handleSubmit, noValidate: true }}
		>
			<DialogTitle>Change password</DialogTitle>
			<DialogContent>
				{done ? (
					<Alert severity="success">{done}</Alert>
				) : (
					<Stack spacing={2} sx={{ pt: 1 }}>
						{error && <Alert severity="error">{error}</Alert>}
						<TextField
							label="Current password"
							type="password"
							autoComplete="current-password"
							value={current}
							onChange={(event) => setCurrent(event.target.value)}
							required
							autoFocus
							fullWidth
						/>
						<TextField
							label="New password"
							type="password"
							autoComplete="new-password"
							value={next}
							onChange={(event) => setNext(event.target.value)}
							helperText="At least 8 characters. Your other devices will be signed out."
							required
							fullWidth
						/>
					</Stack>
				)}
			</DialogContent>
			<DialogActions>
				{done ? (
					<Button onClick={onClose} variant="contained">
						Done
					</Button>
				) : (
					<>
						<Button onClick={onClose} disabled={saving}>
							Cancel
						</Button>
						<Button
							type="submit"
							variant="contained"
							disabled={saving || current === '' || next === ''}
						>
							Change password
						</Button>
					</>
				)}
			</DialogActions>
		</Dialog>
	);
}
