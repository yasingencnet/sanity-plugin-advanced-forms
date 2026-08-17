import {
	DndContext,
	KeyboardSensor,
	PointerSensor,
	closestCenter,
	useSensor,
	useSensors,
	type Announcements,
	type DragEndEvent,
} from '@dnd-kit/core'
import {
	SortableContext,
	rectSortingStrategy,
	sortableKeyboardCoordinates,
	useSortable,
} from '@dnd-kit/sortable'
import {CSS} from '@dnd-kit/utilities'
import {AddIcon} from '@sanity/icons/Add'
import {CopyIcon} from '@sanity/icons/Copy'
import {DragHandleIcon} from '@sanity/icons/DragHandle'
import {EditIcon} from '@sanity/icons/Edit'
import {TrashIcon} from '@sanity/icons/Trash'
import {Badge, Box, Button, Card, Flex, Grid, Inline, Stack, Text} from '@sanity/ui'
import {useCallback, useId, useMemo, useRef, useState} from 'react'
import {
	ArrayOfObjectsItem,
	insert,
	set,
	setIfMissing,
	type ArrayOfObjectsInputProps,
	type ArrayOfObjectsItemMember,
} from 'sanity'
import {fieldName, hasOptions, isFullWidthType, slugify} from '../shared'
import {FieldPaletteDialog} from './FieldPaletteDialog'
import {entryFor, newField, type PaletteEntry} from './palette'

/**
 * The form builder — a Gravity-Forms-style editor replacing the default
 * array input on a form's `fields`:
 *
 *   · a canvas laying the fields out on the same half/full two-column grid
 *     the site renders, so the editor arranges what the visitor gets;
 *   · a drag handle per card to reorder (dnd-kit, keyboard included) — the
 *     handle and not the whole card, or the quick-action buttons inside it
 *     would never see a click: the pointer sensor claims pointerdown on
 *     whatever carries its listeners;
 *   · quick actions — width toggle, duplicate, delete — and Edit, which
 *     opens Sanity's own item dialog so every schema field (options,
 *     validation, conditional logic) keeps its full editing surface;
 *   · a grouped palette below, one click to add a ready-made field.
 *
 * The members are rendered too, through <ArrayOfObjectsItem> — hidden while
 * closed, visible when open. That is what makes Edit work: `onItemOpen`
 * only marks a path open in form state, and the dialog itself belongs to
 * the member's own item component. A builder that renders its cards from
 * `value` alone has nothing to draw that dialog, so the pencil does
 * nothing. Keeping every member mounted also keeps previews, presence and
 * validation on the items alive, exactly as the default input has them.
 *
 * All mutation goes through the standard callbacks (onItemMove,
 * onItemRemove, patches on member paths), so history, presence and review
 * changes keep working as they would with the default input.
 */

interface FieldItem {
	_key: string
	fieldType?: string
	label?: string
	name?: string
	required?: boolean
	width?: string
	options?: string[]
	customHtml?: string
	conditions?: {enabled?: boolean}
}

/**
 * What is still missing before this field can go live, in the editor's
 * words. The schema validates the same things; this is the canvas saying
 * which card the document-level error belongs to.
 */
function missingPiece(item: FieldItem): string | null {
	const type = item.fieldType ?? 'text'
	if (type === 'hidden') return item.name ? null : 'Needs a name'
	if (type === 'html') return item.customHtml ? null : 'Needs code'
	if (!item.label) return 'Needs a label'
	if (hasOptions(type) && !(item.options?.length)) return 'Needs options'
	return null
}

/** Stable-enough keys for array members, without pulling in a uuid dep. */
const newKey = () =>
	`field-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

export function FormFieldsInput(props: ArrayOfObjectsInputProps): React.JSX.Element {
	const {
		members,
		onChange,
		onItemOpen,
		onItemMove,
		onItemRemove,
		readOnly,
		renderAnnotation,
		renderBlock,
		renderInlineBlock,
		renderField,
		renderInput,
		renderItem,
		renderPreview,
	} = props

	const dndId = useId()
	const [paletteOpen, setPaletteOpen] = useState(false)
	const addButtonRef = useRef<HTMLButtonElement | null>(null)

	// The picker takes focus when it opens; closing it hands focus back to
	// the button that opened it rather than dropping it on the document.
	const closePalette = useCallback(() => {
		setPaletteOpen(false)
		requestAnimationFrame(() => addButtonRef.current?.focus())
	}, [])

	const itemMembers = useMemo(
		() =>
			members.filter(
				(member): member is ArrayOfObjectsItemMember => member.kind === 'item',
			),
		[members],
	)
	const keys = useMemo(() => itemMembers.map((member) => member.key), [itemMembers])

	const sensors = useSensors(
		useSensor(PointerSensor, {activationConstraint: {distance: 4}}),
		useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}),
	)

	/** Every submission key already in use — see uniqueKey. */
	const takenKeys = useMemo(
		() =>
			new Set(
				itemMembers.map((member) => fieldName(member.item.value as unknown as FieldItem)),
			),
		[itemMembers],
	)

	/**
	 * A submission key nothing else is using. Two fields sharing one is
	 * silent data loss — the browser posts a single value under that name, so
	 * the second answer merges into the first — and the easiest way to reach
	 * it is the obvious one: add the same type twice, or duplicate a field.
	 * So the collision is settled here, at the moment it would be created,
	 * rather than left for the editor to notice. (schema/form.ts also
	 * validates it, for collisions made by renaming.)
	 */
	const uniqueKey = useCallback(
		(base: string) => {
			const root = slugify(base) || 'field'
			if (!takenKeys.has(root)) return root
			let n = 2
			while (takenKeys.has(`${root}-${n}`)) n += 1
			return `${root}-${n}`
		},
		[takenKeys],
	)

	/**
	 * Appends a field. It is deliberately not opened for editing: the picker
	 * stays open so several fields can be added in a row, and a settings
	 * dialog thrown on top of it would bury the picker the editor is still
	 * using. The pencil is right there when they are ready.
	 */
	const addField = useCallback(
		(entry: PaletteEntry) => {
			const draft = newField(entry) as Omit<FieldItem, '_key'>
			const _key = newKey()
			const wanted = fieldName({...draft, _key})
			const item: Record<string, unknown> = {...draft, _key}
			// Only pin an explicit name when the derived one is taken — a
			// stable key the editor never asked for is noise in every payload.
			if (takenKeys.has(wanted)) item.name = uniqueKey(wanted)
			if (entry.fieldType === 'hidden') item.name = uniqueKey('hidden-field')
			onChange([setIfMissing([]), insert([item], 'after', [-1])])
		},
		[onChange, takenKeys, uniqueKey],
	)

	const duplicateField = useCallback(
		(item: FieldItem) => {
			const copy: Record<string, unknown> = {
				...item,
				_key: newKey(),
				name: uniqueKey(fieldName(item)),
			}
			if (item.label) copy.label = `${item.label} (copy)`
			onChange(insert([copy], 'after', [{_key: item._key}]))
		},
		[onChange, uniqueKey],
	)

	const toggleWidth = useCallback(
		(item: FieldItem) =>
			onChange(
				set(item.width === 'full' ? 'half' : 'full', [{_key: item._key}, 'width']),
			),
		[onChange],
	)

	const handleDragEnd = useCallback(
		(event: DragEndEvent) => {
			const {active, over} = event
			if (!over || active.id === over.id) return
			// Indices into the array value, not into the filtered list: an
			// unresolvable item occupies a slot without appearing here, and
			// counting past it would reorder a different pair than the one
			// the editor dragged.
			const from = itemMembers.find((member) => member.key === String(active.id))
			const to = itemMembers.find((member) => member.key === String(over.id))
			if (!from || !to) return
			const fromIndex = from.index
			const toIndex = to.index
			// The array input's own move event — it patches the reorder the way
			// the default input does, rather than an unset/insert pair.
			onItemMove({fromIndex, toIndex})
		},
		[itemMembers, onItemMove],
	)

	/**
	 * dnd-kit announces `active.id` verbatim by default, and these ids are
	 * generated keys — "Picked up draggable item field-mf3k9qz8ab" tells a
	 * screen-reader editor nothing. These say the field's name and where it
	 * landed.
	 */
	const announcements = useMemo<Announcements>(() => {
		const nameOf = (id: string | number) => {
			const member = itemMembers.find((m) => m.key === String(id))
			const value = member?.item.value as unknown as FieldItem | undefined
			return value?.label || value?.name || 'Untitled field'
		}
		const positionOf = (id: string | number) => keys.indexOf(String(id)) + 1
		const total = keys.length
		return {
			onDragStart: ({active}) =>
				`Picked up ${nameOf(active.id)}, position ${positionOf(active.id)} of ${total}.`,
			onDragOver: ({active, over}) =>
				over
					? `${nameOf(active.id)} moved to position ${positionOf(over.id)} of ${total}.`
					: undefined,
			onDragEnd: ({active, over}) =>
				over
					? `${nameOf(active.id)} dropped at position ${positionOf(over.id)} of ${total}.`
					: `${nameOf(active.id)} returned to where it was.`,
			onDragCancel: ({active}) =>
				`Reordering cancelled. ${nameOf(active.id)} stayed where it was.`,
		}
	}, [itemMembers, keys])

	return (
		<Stack gap={3}>
			{members.length > 0 ? (
				<Card padding={3} radius={2} tone="transparent" border>
					<DndContext
						id={dndId}
						sensors={sensors}
						collisionDetection={closestCenter}
						onDragEnd={handleDragEnd}
						accessibility={{announcements}}
					>
						<SortableContext items={keys} strategy={rectSortingStrategy}>
							<Grid gridTemplateColumns={2} gap={2}>
								{itemMembers.map((member) => {
									const item = member.item.value as unknown as FieldItem
									return (
										<FieldCard
											key={member.key}
											item={item}
											open={member.open}
											readOnly={Boolean(readOnly) || Boolean(member.item.readOnly)}
											onEdit={() => onItemOpen(member.item.path)}
											onDuplicate={() => duplicateField(item)}
											onRemove={() => onItemRemove(member.key)}
											onToggleWidth={() => toggleWidth(item)}
										/>
									)
								})}
							</Grid>
						</SortableContext>
					</DndContext>
				</Card>
			) : (
				<Card padding={5} radius={2} tone="transparent" border>
					<Stack gap={4}>
						<Stack gap={3}>
							<Text size={1} weight="semibold" align="center">
								This form has no fields yet
							</Text>
							<Text size={1} muted align="center">
								Add the questions you want to ask — a name, an email address,
								a message.
							</Text>
						</Stack>
						<Flex justify="center">
							<Button
								icon={AddIcon}
								text="Add your first field"
								tone="primary"
								fontSize={1}
								padding={3}
								disabled={Boolean(readOnly)}
								onClick={() => setPaletteOpen(true)}
							/>
						</Flex>
					</Stack>
				</Card>
			)}

			{/* An item that failed to resolve against the schema still has to be
			    visible and removable, or its data would be stranded. */}
			{members
				.filter((member) => member.kind === 'error')
				.map((member) => (
					<Card key={member.key} padding={3} radius={2} tone="critical" border>
						<Flex align="center" justify="space-between" gap={3}>
							<Text size={1}>This field type is no longer available. Ask a developer before removing it — its settings go too.</Text>
							<Button
								icon={TrashIcon}
								mode="bleed"
								tone="critical"
								padding={2}
								fontSize={1}
								aria-label="Remove field"
								title="Remove this field — its settings go with it"
								disabled={Boolean(readOnly)}
								onClick={() => onItemRemove(member.key)}
							/>
						</Flex>
					</Card>
				))}

			{/* The members themselves: hidden while closed, shown when open —
			    the open one's dialog is what the pencil above reaches. */}
			{itemMembers.map((member) => (
				<div key={member.key} style={member.open ? undefined : {display: 'none'}}>
					<ArrayOfObjectsItem
						member={member}
						renderAnnotation={renderAnnotation}
						renderBlock={renderBlock}
						renderInlineBlock={renderInlineBlock}
						renderItem={renderItem}
						renderField={renderField}
						renderInput={renderInput}
						renderPreview={renderPreview}
					/>
				</div>
			))}

			{itemMembers.length > 0 && (
				<Flex>
					<Button
						ref={addButtonRef}
						icon={AddIcon}
						text="Add field"
						mode="ghost"
						fontSize={1}
						padding={3}
						disabled={Boolean(readOnly)}
						onClick={() => setPaletteOpen(true)}
					/>
				</Flex>
			)}

			{paletteOpen && (
				<FieldPaletteDialog
					count={itemMembers.length}
					onAdd={addField}
					onClose={closePalette}
				/>
			)}
		</Stack>
	)
}

function FieldCard(props: {
	item: FieldItem
	open: boolean
	readOnly: boolean
	onEdit: () => void
	onDuplicate: () => void
	onRemove: () => void
	onToggleWidth: () => void
}): React.JSX.Element {
	const {item, open, readOnly, onEdit, onDuplicate, onRemove, onToggleWidth} = props
	const [focused, setFocused] = useState(false)
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({id: item._key, disabled: readOnly})

	const type = item.fieldType ?? 'text'
	const entry = entryFor(type)
	const Icon = entry?.icon
	const alwaysFull = isFullWidthType(type)
	const full = item.width === 'full' || alwaysFull
	const missing = missingPiece(item)
	const title =
		type === 'html'
			? 'Embed code'
			: type === 'hidden'
				? item.name || 'Hidden value'
				: item.label || 'Untitled field'

	const widthTitle = alwaysFull
		? 'This field always takes the whole row'
		: full
			? 'Switch to half width'
			: 'Switch to full width'

	return (
		<Card
			ref={setNodeRef}
			padding={3}
			radius={2}
			border
			tone={
				isDragging || open || focused ? 'primary' : missing ? 'caution' : 'default'
			}
			style={{
				gridColumn: full ? 'span 2' : 'span 1',
				transform: CSS.Transform.toString(transform),
				transition: transition ?? undefined,
				opacity: isDragging ? 0.6 : 1,
			}}
		>
			<Stack gap={3}>
				<Flex align="center" gap={2}>
					{/* The only draggable part of the card. A button so keyboard
					    dragging has something to focus; touchAction none so a
					    touch drag isn't taken by the scroller. */}
					<Button
						ref={setActivatorNodeRef}
						icon={DragHandleIcon}
						mode="bleed"
						padding={2}
						fontSize={1}
						aria-label={`Reorder ${title}`}
						title="Drag to reorder"
						disabled={readOnly}
						style={{cursor: readOnly ? 'default' : 'grab', touchAction: 'none'}}
						{...attributes}
						{...listeners}
					/>
					{Icon && (
						<Text size={1} muted>
							<Icon />
						</Text>
					)}
					<Box flex={1}>
						<Text size={1} weight="semibold" textOverflow="ellipsis">
							{title}
							{item.required && (
								<>
									{' *'}
									{/* The asterisk is punctuation a screen reader may not
									    speak, so the word rides along out of sight. */}
									<span
										style={{
											position: 'absolute',
											width: 1,
											height: 1,
											overflow: 'hidden',
											clip: 'rect(0 0 0 0)',
											whiteSpace: 'nowrap',
										}}
									>
										{' '}
										(required)
									</span>
								</>
							)}
						</Text>
					</Box>
					{missing && (
						<Badge fontSize={0} tone="caution">
							{missing}
						</Badge>
					)}
					<Badge fontSize={0}>{entry?.badge ?? type}</Badge>
					{item.conditions?.enabled && (
						<Badge fontSize={0} tone="primary">
							if…
						</Badge>
					)}
				</Flex>
				<Inline gap={1}>
					<Button
						icon={EditIcon}
						mode="bleed"
						padding={2}
						fontSize={1}
						aria-label={`Edit ${title}`}
						title="Edit field settings"
						onFocus={() => setFocused(true)}
						onBlur={() => setFocused(false)}
						onClick={onEdit}
					/>
					<Button
						text={full ? 'Full width' : 'Half width'}
						mode="bleed"
						padding={2}
						fontSize={1}
						aria-label={widthTitle}
						title={widthTitle}
						disabled={alwaysFull || type === 'hidden' || readOnly}
						onClick={onToggleWidth}
					/>
					<Button
						icon={CopyIcon}
						mode="bleed"
						padding={2}
						fontSize={1}
						aria-label={`Duplicate ${title}`}
						title="Duplicate this field"
						disabled={readOnly}
						onClick={onDuplicate}
					/>
					<Button
						icon={TrashIcon}
						mode="bleed"
						tone="critical"
						padding={2}
						fontSize={1}
						aria-label={`Delete ${title}`}
						title="Delete this field — undo with Cmd/Ctrl+Z"
						disabled={readOnly}
						onClick={onRemove}
					/>
				</Inline>
			</Stack>
		</Card>
	)
}
