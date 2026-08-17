import {ResetIcon} from '@sanity/icons/Reset'
import {TrashIcon} from '@sanity/icons/Trash'
import {
	Badge,
	Box,
	Button,
	Card,
	Flex,
	Inline,
	Spinner,
	Stack,
	Tab,
	TabList,
	Text,
} from '@sanity/ui'
import {useCallback, useEffect, useMemo, useState} from 'react'
import {useClient} from 'sanity'

/**
 * The submissions inbox — a dedicated Studio tool, because form submissions
 * are triage work (read, mark, delete) rather than authoring. Reads with the
 * Studio member's own credentials, so the private `formSubmission.` ids
 * resolve here while staying invisible to the public dataset.
 */

const API_VERSION = '2025-02-19'

interface SubmissionField {
	_key: string
	key?: string
	label?: string
	value?: string
}

interface Submission {
	_id: string
	formTitle?: string
	submittedAt?: string
	status?: string
	fields?: SubmissionField[]
}

const QUERY = `*[_type == "formSubmission"] | order(submittedAt desc) [0...200] {
	_id, formTitle, submittedAt, status, fields
}`

const STATUSES = ['all', 'pending', 'read', 'spam'] as const
type StatusFilter = (typeof STATUSES)[number]

const TONE: Record<string, 'caution' | 'positive' | 'critical' | 'default'> = {
	pending: 'caution',
	read: 'positive',
	spam: 'critical',
}

const formatDate = (iso?: string) =>
	iso
		? new Date(iso).toLocaleString('en-US', {
				month: 'short',
				day: 'numeric',
				year: 'numeric',
				hour: '2-digit',
				minute: '2-digit',
			})
		: 'Unknown date'

export function SubmissionsTool(): React.JSX.Element {
	const client = useClient({apiVersion: API_VERSION})
	const [submissions, setSubmissions] = useState<Submission[] | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [filter, setFilter] = useState<StatusFilter>('all')
	const [openId, setOpenId] = useState<string | null>(null)

	const load = useCallback(() => {
		setError(null)
		client
			.fetch<Submission[]>(QUERY)
			.then(setSubmissions)
			.catch((err) => setError(err.message ?? 'Failed to load submissions.'))
	}, [client])

	useEffect(load, [load])

	const setStatus = useCallback(
		(id: string, status: string) => {
			// Optimistic: the list reflects the change while the patch lands.
			setSubmissions((prev) =>
				prev ? prev.map((s) => (s._id === id ? {...s, status} : s)) : prev,
			)
			client.patch(id).set({status}).commit().catch(load)
		},
		[client, load],
	)

	const remove = useCallback(
		(id: string) => {
			setSubmissions((prev) => (prev ? prev.filter((s) => s._id !== id) : prev))
			setOpenId((prev) => (prev === id ? null : prev))
			client.delete(id).catch(load)
		},
		[client, load],
	)

	const open = useCallback(
		(submission: Submission) => {
			setOpenId((prev) => (prev === submission._id ? null : submission._id))
			// Opening an unread submission reads it — the inbox convention.
			if (submission.status === 'pending') setStatus(submission._id, 'read')
		},
		[setStatus],
	)

	const visible = useMemo(
		() =>
			(submissions ?? []).filter((s) => filter === 'all' || (s.status ?? 'pending') === filter),
		[submissions, filter],
	)

	const counts = useMemo(() => {
		const all = submissions ?? []
		return {
			all: all.length,
			pending: all.filter((s) => (s.status ?? 'pending') === 'pending').length,
			read: all.filter((s) => s.status === 'read').length,
			spam: all.filter((s) => s.status === 'spam').length,
		}
	}, [submissions])

	return (
		<Box padding={4} style={{maxWidth: 900, margin: '0 auto'}}>
			<Stack gap={4}>
				<Flex align="center" justify="space-between">
					<Text size={3} weight="semibold">
						Form submissions
					</Text>
					<Button
						icon={ResetIcon}
						text="Refresh"
						mode="ghost"
						onClick={load}
						fontSize={1}
					/>
				</Flex>

				<TabList gap={1}>
					{STATUSES.map((status) => (
						<Tab
							key={status}
							id={`tab-${status}`}
							aria-controls="submission-list"
							selected={filter === status}
							onClick={() => setFilter(status)}
							label={`${status.charAt(0).toUpperCase()}${status.slice(1)} (${counts[status]})`}
							fontSize={1}
						/>
					))}
				</TabList>

				{error && (
					<Card padding={3} tone="critical" radius={2}>
						<Text size={1}>{error}</Text>
					</Card>
				)}

				{!submissions && !error && (
					<Flex justify="center" padding={5}>
						<Spinner muted />
					</Flex>
				)}

				{submissions && visible.length === 0 && (
					<Card padding={4} tone="transparent" radius={2} border>
						<Text size={1} muted>
							No submissions here.
						</Text>
					</Card>
				)}

				<Stack gap={2} id="submission-list">
					{visible.map((submission) => {
						const isOpen = openId === submission._id
						const status = submission.status ?? 'pending'
						return (
							<Card key={submission._id} radius={2} border>
								<Card
									padding={3}
									radius={2}
									tone={status === 'pending' ? 'primary' : 'default'}
									style={{cursor: 'pointer'}}
									onClick={() => open(submission)}
								>
									<Flex align="center" justify="space-between" gap={3}>
										<Stack gap={2}>
											<Text size={2} weight={status === 'pending' ? 'semibold' : 'regular'}>
												{submission.formTitle || 'Submission'}
											</Text>
											<Text size={1} muted>
												{formatDate(submission.submittedAt)}
											</Text>
										</Stack>
										<Badge tone={TONE[status] ?? 'default'}>{status}</Badge>
									</Flex>
								</Card>

								{isOpen && (
									<Box padding={3}>
										<Stack gap={3}>
											{(submission.fields ?? []).map((field) => (
												<Stack key={field._key} gap={2}>
													<Text size={1} weight="semibold">
														{field.label || field.key || 'Field'}
													</Text>
													<Text size={1} style={{whiteSpace: 'pre-wrap'}}>
														{field.value || '—'}
													</Text>
												</Stack>
											))}
											<Inline gap={2}>
												{status !== 'pending' && (
													<Button
														text="Mark unread"
														mode="ghost"
														fontSize={1}
														onClick={() => setStatus(submission._id, 'pending')}
													/>
												)}
												{status !== 'spam' ? (
													<Button
														text="Spam"
														mode="ghost"
														tone="critical"
														fontSize={1}
														onClick={() => setStatus(submission._id, 'spam')}
													/>
												) : (
													<Button
														text="Not spam"
														mode="ghost"
														fontSize={1}
														onClick={() => setStatus(submission._id, 'read')}
													/>
												)}
												<Button
													icon={TrashIcon}
													text="Delete"
													mode="ghost"
													tone="critical"
													fontSize={1}
													onClick={() => remove(submission._id)}
												/>
											</Inline>
										</Stack>
									</Box>
								)}
							</Card>
						)
					})}
				</Stack>
			</Stack>
		</Box>
	)
}
