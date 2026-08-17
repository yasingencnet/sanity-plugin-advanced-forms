import {CheckmarkCircleIcon} from '@sanity/icons/CheckmarkCircle'
import {SearchIcon} from '@sanity/icons/Search'
import {
	Box,
	Button,
	Card,
	Dialog,
	Flex,
	Grid,
	Label,
	Stack,
	Text,
	TextInput,
} from '@sanity/ui'
import {useCallback, useMemo, useState} from 'react'
import {PALETTE, matchesQuery, type PaletteEntry} from './palette'

/**
 * The "add a field" picker: every field type as a card that says what it is
 * for, grouped and searchable.
 *
 * It stays open after adding. Building a form means adding five or six
 * fields in a row, and a picker that dismissed itself each time would make
 * that five or six round trips through the same button — so the footer
 * reports what was just added instead, and the editor closes when done.
 */

interface FieldPaletteDialogProps {
	onAdd: (entry: PaletteEntry) => void
	onClose: () => void
	/** How many fields the form has, so the footer can say. */
	count: number
}

export function FieldPaletteDialog(props: FieldPaletteDialogProps): React.JSX.Element {
	const {onAdd, onClose, count} = props
	const [query, setQuery] = useState('')
	const [active, setActive] = useState<string | null>(null)
	const [lastAdded, setLastAdded] = useState<string | null>(null)

	const groups = useMemo(
		() =>
			PALETTE.map((group) => ({
				...group,
				entries: group.entries.filter((entry) => matchesQuery(entry, query)),
			})).filter((group) => group.entries.length > 0),
		[query],
	)

	const add = useCallback(
		(entry: PaletteEntry) => {
			onAdd(entry)
			setLastAdded(entry.title)
		},
		[onAdd],
	)

	/**
	 * Enter adds the first card the search left standing — the fast path for
	 * anyone who would rather type than aim. Only while searching: Enter on an
	 * empty box would otherwise add a short-text field out of nowhere.
	 */
	const handleKeyDown = useCallback(
		(event: React.KeyboardEvent<HTMLInputElement>) => {
			if (event.key !== 'Enter' || !query.trim()) return
			const first = groups[0]?.entries[0]
			if (!first) return
			event.preventDefault()
			add(first)
		},
		[add, groups, query],
	)

	return (
		<Dialog
			id="advanced-forms-add-field"
			header="Add a field"
			width={2}
			onClose={onClose}
			onClickOutside={onClose}
			footer={
				<Box padding={3}>
					<Flex align="center" justify="space-between" gap={3}>
						<Flex align="center" gap={2} aria-live="polite" aria-atomic="true">
							{lastAdded && (
								<>
									<Text size={1}>
										<CheckmarkCircleIcon />
									</Text>
									<Text size={1} weight="medium">
										Added {lastAdded} — {count} field{count === 1 ? '' : 's'} in this
										form
									</Text>
								</>
							)}
						</Flex>
						<Button text="Done" tone="primary" onClick={onClose} fontSize={1} />
					</Flex>
				</Box>
			}
		>
			<Box padding={4}>
				<Stack gap={4}>
					<TextInput
						// The search is the keyboard fast path, so it takes the focus
						// the dialog would otherwise keep on its own container.
						autoFocus
						icon={SearchIcon}
						placeholder="Search field types…"
						value={query}
						onChange={(event) => setQuery(event.currentTarget.value)}
						onKeyDown={handleKeyDown}
						clearButton={query.length > 0}
						onClear={() => setQuery('')}
						fontSize={1}
						radius={2}
					/>

					{query.trim() && groups[0]?.entries[0] && (
						<Text size={1} muted>
							Press Enter to add “{groups[0].entries[0].title}”.
						</Text>
					)}

					{groups.length === 0 && (
						<Card padding={4} radius={2} tone="transparent" border role="status">
							<Text size={1} muted align="center">
								Nothing matches “{query}”. Try “email”, “choice”, or “date”.
							</Text>
						</Card>
					)}

					{groups.map((group) => (
						<Stack key={group.title} gap={3}>
							<Label size={0} muted>
								{group.title}
							</Label>
							<Grid gridTemplateColumns={2} gap={2}>
								{group.entries.map((entry) => {
									const Icon = entry.icon
									return (
										<Card
											key={entry.fieldType}
											as="button"
											type="button"
											radius={2}
											padding={3}
											border
											tone={active === entry.fieldType ? 'primary' : 'default'}
											onClick={() => add(entry)}
											onMouseEnter={() => setActive(entry.fieldType)}
											onMouseLeave={() => setActive(null)}
											onFocus={() => setActive(entry.fieldType)}
											onBlur={() => setActive(null)}
											style={{
												cursor: 'pointer',
												textAlign: 'left',
												width: '100%',
											}}
										>
											<Flex align="flex-start" gap={3}>
												<Text size={2} muted>
													<Icon />
												</Text>
												<Stack flex={1} gap={2}>
													<Text size={1} weight="semibold">
														{entry.title}
													</Text>
													<Text size={1} muted style={{lineHeight: 1.4}}>
														{entry.description}
													</Text>
												</Stack>
											</Flex>
										</Card>
									)
								})}
							</Grid>
						</Stack>
					))}
				</Stack>
			</Box>
		</Dialog>
	)
}
