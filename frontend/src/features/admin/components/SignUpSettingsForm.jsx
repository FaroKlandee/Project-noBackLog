/**
 * @fileoverview The admin form for who can create an account: anyone, only
 * people with an invite link, or nobody. Existing accounts are unaffected
 * whichever is chosen.
 *
 * Loads the saved mode (`GET /api/admin/settings/sign-up`) and saves it
 * (`PUT`). Calls `onChange(mode)` with the saved mode after loading and after
 * each save, so the invites section can say whether its links work.
 */

import {
	Alert,
	Box,
	Button,
	CircularProgress,
	FormControlLabel,
	Radio,
	RadioGroup,
	Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import LoadError from '../../../shared/components/LoadError';
import { getSignUpSettings, updateSignUpSettings } from '../api/adminService';

/** The three modes, in the API's spelling, with their labels and hints. */
export const SIGN_UP_MODES = [
	{ value: 'Open', label: 'Anyone', help: 'Anyone with the address can create an account.' },
	{
		value: 'InviteOnly',
		label: 'Invite only',
		help: 'Only someone with an invite link made below can create an account.',
	},
	{ value: 'Closed', label: 'Nobody', help: 'No new accounts, not even with an invite link.' },
];

/**
 * @param {Object} props
 * @param {(mode: string) => void} [props.onChange] - Told the saved mode.
 */
export default function SignUpSettingsForm({ onChange }) {
	const [saved, setSaved] = useState(null);
	const [mode, setMode] = useState(null);
	const [loadError, setLoadError] = useState(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);
	const [success, setSuccess] = useState(false);

	const load = useCallback(() => {
		setLoadError(null);
		getSignUpSettings()
			.then((response) => {
				setSaved(response.data.mode);
				setMode(response.data.mode);
				onChange?.(response.data.mode);
			})
			.catch((err) => setLoadError(err.message));
	}, [onChange]);

	useEffect(() => {
		load();
	}, [load]);

	if (loadError) {
		return (
			<LoadError title="Couldn't load the sign-up setting" message={loadError} onRetry={load} />
		);
	}

	if (!mode) {
		return <CircularProgress size={24} aria-label="Loading the sign-up setting…" />;
	}

	const handleSubmit = async (event) => {
		event.preventDefault();
		setError(null);
		setSuccess(false);
		setSaving(true);
		try {
			const response = await updateSignUpSettings(mode);
			setSaved(response.data.mode);
			setMode(response.data.mode);
			setSuccess(true);
			onChange?.(response.data.mode);
		} catch (err) {
			setError(err.message);
		} finally {
			setSaving(false);
		}
	};

	return (
		<Box
			component="form"
			onSubmit={handleSubmit}
			noValidate
			sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
		>
			<RadioGroup
				aria-label="Who can create an account"
				value={mode}
				onChange={(event) => {
					setMode(event.target.value);
					setSuccess(false);
				}}
			>
				{SIGN_UP_MODES.map((option) => (
					<FormControlLabel
						key={option.value}
						value={option.value}
						control={<Radio />}
						sx={{ alignItems: 'flex-start', mb: 1, '& .MuiRadio-root': { pt: 0.5 } }}
						label={
							<Box>
								<Typography>{option.label}</Typography>
								<Typography variant="body2" color="text.secondary">
									{option.help}
								</Typography>
							</Box>
						}
					/>
				))}
			</RadioGroup>

			{error && <Alert severity="error">{error}</Alert>}
			{success && <Alert severity="success">Saved. Existing accounts are unaffected.</Alert>}

			<Box>
				<Button type="submit" variant="contained" disabled={saving || mode === saved}>
					Save sign-up setting
				</Button>
			</Box>
		</Box>
	);
}
