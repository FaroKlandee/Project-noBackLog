/**
 * @fileoverview The admin form for the app-wide time-tracking limits: how
 * many entries one card can hold, and how many timers one user can have
 * running at once.
 *
 * Loads the limits in effect (`GET /api/timelogs/settings`), and saves both
 * together (`PUT /api/admin/settings/time-tracking`). The ranges match the
 * API's, so an out-of-range value is caught here before a request is sent;
 * the server's message is still shown if it refuses anyway.
 */

import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import LoadError from '../../../shared/components/LoadError';
import { getTimeLogSettings } from '../../timeLogs/index.js';
import { updateTimeTrackingSettings } from '../api/adminService';

/** Field definitions: API key, label, inclusive range and hint. */
const FIELDS = [
	{
		key: 'maxEntriesPerCard',
		label: 'Entries per card',
		max: 100,
		help: 'Most time entries one card can hold. A running timer counts as one.',
	},
	{
		key: 'maxRunningTimers',
		label: 'Running timers per user',
		max: 20,
		help: 'How many timers one person can have running at the same time.',
	},
];

/** The error for a field's text, or null when it's a whole number in range. */
function validate(text, max) {
	const value = Number(text);
	if (text.trim() === '' || !Number.isInteger(value) || value < 1 || value > max) {
		return `Enter a whole number from 1 to ${max}.`;
	}
	return null;
}

const toText = (limits) => ({
	maxEntriesPerCard: String(limits.maxEntriesPerCard),
	maxRunningTimers: String(limits.maxRunningTimers),
});

export default function TimeTrackingSettingsForm() {
	const [saved, setSaved] = useState(null);
	const [values, setValues] = useState(null);
	const [loadError, setLoadError] = useState(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);
	const [success, setSuccess] = useState(false);

	const load = useCallback(() => {
		setLoadError(null);
		getTimeLogSettings()
			.then((response) => {
				setSaved(toText(response.data));
				setValues(toText(response.data));
			})
			.catch((err) => setLoadError(err.message));
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	if (loadError) {
		return (
			<LoadError
				title="Couldn't load the time-tracking limits"
				message={loadError}
				onRetry={load}
			/>
		);
	}

	if (!values) {
		return <CircularProgress size={24} aria-label="Loading time-tracking limits…" />;
	}

	const errors = Object.fromEntries(FIELDS.map((f) => [f.key, validate(values[f.key], f.max)]));
	const invalid = FIELDS.some((f) => errors[f.key]);
	const changed = FIELDS.some((f) => Number(values[f.key]) !== Number(saved[f.key]));

	const handleChange = (key) => (event) => {
		setValues((current) => ({ ...current, [key]: event.target.value }));
		setSuccess(false);
	};

	const handleSubmit = async (event) => {
		event.preventDefault();
		setError(null);
		setSuccess(false);
		setSaving(true);
		try {
			const response = await updateTimeTrackingSettings({
				maxEntriesPerCard: Number(values.maxEntriesPerCard),
				maxRunningTimers: Number(values.maxRunningTimers),
			});
			setSaved(toText(response.data));
			setValues(toText(response.data));
			setSuccess(true);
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
			aria-label="Time-tracking limits"
			sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
		>
			<Typography variant="body2" color="text.secondary">
				These limits apply to everyone as soon as you save. Lowering one doesn't delete anything:
				entries and timers already over the new limit stay, and only new ones are refused.
			</Typography>

			{error && (
				<Alert severity="error" onClose={() => setError(null)}>
					{error}
				</Alert>
			)}
			{success && <Alert severity="success">Saved. The new limits apply to everyone now.</Alert>}

			<Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
				{FIELDS.map((field) => (
					<TextField
						key={field.key}
						label={field.label}
						type="number"
						value={values[field.key]}
						onChange={handleChange(field.key)}
						error={Boolean(errors[field.key])}
						helperText={errors[field.key] ?? `${field.help} 1–${field.max}.`}
						slotProps={{ htmlInput: { min: 1, max: field.max, step: 1, inputMode: 'numeric' } }}
						sx={{ flex: '1 1 220px' }}
					/>
				))}
			</Box>

			<Box>
				<Button type="submit" variant="contained" disabled={saving || invalid || !changed}>
					{saving ? 'Saving…' : 'Save limits'}
				</Button>
			</Box>
		</Box>
	);
}
