/**
 * @fileoverview The admin's invites: make a single-use link for one email,
 * copy it to send yourself, and see or revoke the ones not used yet.
 *
 * The link is shown once, right after it's made: the API keeps only a hash
 * of its token, so it can't be shown again (make a new one instead, which
 * replaces the old link). Links last 7 days.
 *
 * Links work while sign-up is open or invite-only; `mode` (the saved
 * sign-up mode) adds a warning while it is closed.
 */

import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import {
	Alert,
	Box,
	Button,
	CircularProgress,
	IconButton,
	InputAdornment,
	List,
	ListItem,
	ListItemText,
	TextField,
	Tooltip,
	Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import LoadError from '../../../shared/components/LoadError';
import { createInvite, getInvites, revokeInvite } from '../api/adminService';

/** The create-account address with the token, on this site. */
export const inviteLink = (token) =>
	`${window.location.origin}/register?invite=${encodeURIComponent(token)}`;

const formatDate = (iso) =>
	new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * @param {Object} props
 * @param {string|null} [props.mode] - The saved sign-up mode, once known.
 */
export default function InviteManager({ mode }) {
	const [invites, setInvites] = useState(null);
	const [loadError, setLoadError] = useState(null);
	const [email, setEmail] = useState('');
	const [creating, setCreating] = useState(false);
	const [error, setError] = useState(null);
	const [created, setCreated] = useState(null);
	const [copied, setCopied] = useState(false);
	const [revokingId, setRevokingId] = useState(null);

	const load = useCallback(() => {
		setLoadError(null);
		getInvites()
			.then((response) => setInvites(response.data))
			.catch((err) => setLoadError(err.message));
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	if (loadError) {
		return <LoadError title="Couldn't load invites" message={loadError} onRetry={load} />;
	}

	if (!invites) {
		return <CircularProgress size={24} aria-label="Loading invites…" />;
	}

	const handleCreate = async (event) => {
		event.preventDefault();
		setError(null);
		setCreated(null);
		setCopied(false);
		setCreating(true);
		try {
			const response = await createInvite(email.trim());
			const { token, ...invite } = response.data;
			setCreated({ email: invite.email, link: inviteLink(token) });
			setInvites((current) => [invite, ...current.filter((i) => i.email !== invite.email)]);
			setEmail('');
		} catch (err) {
			setError(err.message);
		} finally {
			setCreating(false);
		}
	};

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(created.link);
			setCopied(true);
		} catch {
			setError("Couldn't copy the link. Select it and copy it yourself.");
		}
	};

	const handleRevoke = async (invite) => {
		setError(null);
		setRevokingId(invite.id);
		try {
			await revokeInvite(invite.id);
			setInvites((current) => current.filter((i) => i.id !== invite.id));
			if (created?.email === invite.email) setCreated(null);
		} catch (err) {
			setError(err.message);
		} finally {
			setRevokingId(null);
		}
	};

	return (
		<Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
			{mode === 'Closed' && (
				<Alert severity="warning">
					Sign-up is set to nobody, so invite links won't work until you change it.
				</Alert>
			)}

			<Box
				component="form"
				onSubmit={handleCreate}
				noValidate
				aria-label="New invite"
				sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', flexWrap: 'wrap' }}
			>
				<TextField
					label="Email to invite"
					type="email"
					size="small"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					sx={{ flex: '1 1 220px' }}
				/>
				<Button type="submit" variant="outlined" disabled={creating || email.trim() === ''}>
					Create invite
				</Button>
			</Box>

			{error && (
				<Alert severity="error" onClose={() => setError(null)}>
					{error}
				</Alert>
			)}

			{created && (
				<Alert severity="success" onClose={() => setCreated(null)}>
					<Typography variant="body2" sx={{ mb: 1 }}>
						Invite for {created.email} created. Copy the link and send it to them: it won't be shown
						again, and it works once, for 7 days.
					</Typography>
					<TextField
						value={created.link}
						size="small"
						fullWidth
						onFocus={(event) => event.target.select()}
						slotProps={{
							htmlInput: { readOnly: true, 'aria-label': 'Invite link' },
							input: {
								endAdornment: (
									<InputAdornment position="end">
										<Tooltip title={copied ? 'Copied' : 'Copy link'}>
											<IconButton
												aria-label={copied ? 'Copied' : 'Copy link'}
												onClick={handleCopy}
												edge="end"
												size="small"
											>
												<ContentCopyIcon fontSize="small" />
											</IconButton>
										</Tooltip>
									</InputAdornment>
								),
							},
						}}
					/>
				</Alert>
			)}

			{invites.length === 0 ? (
				<Typography variant="body2" color="text.secondary">
					No invites waiting to be used.
				</Typography>
			) : (
				<List disablePadding aria-label="Pending invites">
					{invites.map((invite) => (
						<ListItem
							key={invite.id}
							divider
							secondaryAction={
								<Tooltip title="Revoke">
									<span>
										<IconButton
											edge="end"
											aria-label={`Revoke invite for ${invite.email}`}
											onClick={() => handleRevoke(invite)}
											disabled={revokingId !== null}
										>
											<CloseIcon />
										</IconButton>
									</span>
								</Tooltip>
							}
						>
							<ListItemText
								primary={invite.email}
								secondary={`Expires ${formatDate(invite.expiresAt)}`}
								slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }}
								sx={{ pr: 4 }}
							/>
						</ListItem>
					))}
				</List>
			)}
		</Box>
	);
}
