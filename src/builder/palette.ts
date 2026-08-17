import {BlockContentIcon} from '@sanity/icons/BlockContent'
import {CalendarIcon} from '@sanity/icons/Calendar'
import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {CircleIcon} from '@sanity/icons/Circle'
import {CodeIcon} from '@sanity/icons/Code'
import {EnvelopeIcon} from '@sanity/icons/Envelope'
import {EyeClosedIcon} from '@sanity/icons/EyeClosed'
import {LinkIcon} from '@sanity/icons/Link'
import {ListIcon} from '@sanity/icons/List'
import {MobileDeviceIcon} from '@sanity/icons/MobileDevice'
import {NumberIcon} from '@sanity/icons/Number'
import {SelectIcon} from '@sanity/icons/Select'
import {TextIcon} from '@sanity/icons/Text'
import type {ElementType} from 'react'
import {isFullWidthType} from '../shared'

/**
 * The builder's field palette.
 *
 * Named for the person filling the form in, not for the input element that
 * happens to render it: an editor picking "Long text" knows what they are
 * getting, where "Textarea" asks them to know HTML. The developer words
 * survive as search keywords, so anyone who does think in `textarea` or
 * `radio` still finds the right card.
 *
 * `badge` is the same thing said in one word, for the canvas cards where
 * there is no room for the full name.
 */

export interface PaletteEntry {
	fieldType: string
	/** Plain-language name, shown on the palette card. */
	title: string
	/** One word for the canvas card's type badge. */
	badge: string
	/** What it is for, in the editor's terms. */
	description: string
	icon: ElementType
	/** Extra search terms — including the developer name for this input. */
	keywords?: string[]
	/** Extra initial values beyond fieldType/width. */
	defaults?: Record<string, unknown>
}

export interface PaletteGroup {
	title: string
	entries: PaletteEntry[]
}

export const PALETTE: PaletteGroup[] = [
	{
		title: 'Basics',
		entries: [
			{
				fieldType: 'text',
				title: 'Short text',
				badge: 'Text',
				description: 'One line — a name, a company, a job title.',
				icon: TextIcon,
				keywords: ['input', 'string', 'single line', 'name'],
			},
			{
				fieldType: 'textarea',
				title: 'Long text',
				badge: 'Long text',
				description: 'A paragraph or more — messages, notes, details.',
				icon: BlockContentIcon,
				keywords: ['textarea', 'multiline', 'message', 'comment'],
			},
			{
				fieldType: 'email',
				title: 'Email address',
				badge: 'Email',
				description: 'Checked for a valid address before the form will send.',
				icon: EnvelopeIcon,
				keywords: ['mail', 'e-mail', 'address'],
			},
			{
				fieldType: 'tel',
				title: 'Phone number',
				badge: 'Phone',
				description: 'Checked against a US or international format.',
				icon: MobileDeviceIcon,
				keywords: ['tel', 'telephone', 'mobile', 'cell'],
			},
			{
				fieldType: 'number',
				title: 'Number',
				badge: 'Number',
				description: 'Digits only, with an optional lowest and highest value.',
				icon: NumberIcon,
				keywords: ['numeric', 'quantity', 'amount', 'budget'],
			},
			{
				fieldType: 'url',
				title: 'Website link',
				badge: 'Link',
				description: 'A full web address, like https://example.com.',
				icon: LinkIcon,
				keywords: ['url', 'link', 'site', 'https'],
			},
			{
				fieldType: 'date',
				title: 'Date',
				badge: 'Date',
				description: 'A single day, picked from a calendar.',
				icon: CalendarIcon,
				keywords: ['calendar', 'day', 'when', 'deadline'],
			},
		],
	},
	{
		title: 'Choices',
		entries: [
			{
				fieldType: 'select',
				title: 'Dropdown — pick one',
				badge: 'Dropdown',
				description: 'Pick one from a list that opens when clicked. Best for long lists.',
				icon: SelectIcon,
				keywords: ['select', 'menu', 'picker', 'one of'],
			},
			{
				fieldType: 'radio',
				title: 'Multiple choice — pick one',
				badge: 'Pick one',
				description: 'Pick one, with every option on show. Best for two to five.',
				icon: CircleIcon,
				keywords: ['radio', 'radio group', 'one of', 'options', 'multiple choice'],
			},
			{
				fieldType: 'checkboxes',
				title: 'Checkboxes — pick several',
				badge: 'Pick several',
				description: 'Pick as many as apply, every option on show.',
				icon: ListIcon,
				keywords: ['checkbox', 'multiple', 'many', 'multi select'],
			},
			{
				fieldType: 'checkbox',
				title: 'Agreement box',
				badge: 'Agreement',
				description: 'A single box to tick — consent, terms, opt-in.',
				icon: CheckmarkIcon,
				keywords: ['consent', 'terms', 'gdpr', 'opt in', 'single checkbox'],
			},
		],
	},
	{
		title: 'Advanced',
		entries: [
			{
				fieldType: 'hidden',
				title: 'Hidden value',
				badge: 'Hidden',
				description:
					'The visitor never sees this. Use it to tag where a submission came from. Needs a name and a value.',
				icon: EyeClosedIcon,
				keywords: ['hidden', 'tracking', 'source', 'campaign', 'utm'],
			},
			{
				fieldType: 'html',
				title: 'Embed code',
				badge: 'Embed',
				description:
					'Paste code from another service — a robot check like reCAPTCHA, for example.',
				icon: CodeIcon,
				keywords: ['html', 'custom', 'captcha', 'recaptcha', 'turnstile', 'widget'],
			},
		],
	},
]

/** Every entry, flat — for lookups by field type. */
export const PALETTE_ENTRIES: PaletteEntry[] = PALETTE.flatMap((group) => group.entries)

const BY_TYPE = new Map(PALETTE_ENTRIES.map((entry) => [entry.fieldType, entry]))

export const entryFor = (fieldType?: string): PaletteEntry | undefined =>
	BY_TYPE.get(fieldType ?? '')

/** Whether an entry answers to a search term. */
export function matchesQuery(entry: PaletteEntry, query: string): boolean {
	const q = query.trim().toLowerCase()
	if (!q) return true
	return [entry.title, entry.description, entry.fieldType, ...(entry.keywords ?? [])]
		.join(' ')
		.toLowerCase()
		.includes(q)
}

/**
 * Labels a dropped field only where the type's own name is a question a
 * visitor could sensibly be asked — "Email address" is a label, "Short text"
 * is a description of an input. The rest arrive unlabelled on purpose: the
 * schema's required-label rule then makes the editor name the field, which
 * is also what keeps two fields from deriving the same submission key.
 */
const SELF_LABELLING = ['email', 'tel', 'number', 'url', 'date']

/** A new array item for a palette entry — key generation is the caller's. */
export function newField(entry: PaletteEntry): Record<string, unknown> {
	return {
		_type: 'formField',
		fieldType: entry.fieldType,
		width: isFullWidthType(entry.fieldType) ? 'full' : 'half',
		...(SELF_LABELLING.includes(entry.fieldType) && {label: entry.title}),
		...entry.defaults,
	}
}
