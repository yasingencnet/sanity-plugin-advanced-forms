/**
 * Logic shared verbatim by the site renderer (browser bundle) and the
 * submission handler (server): how a field gets its submission key, and how
 * conditional-logic rules resolve. One implementation, imported by both, so
 * the two can never disagree about what a visitor was shown.
 *
 * Nothing here may import anything — this file ships to the browser.
 */

export interface ConditionRule {
	_key?: string
	/** The watched field's submission name (see fieldName). */
	field?: string
	operator?:
		| 'is'
		| 'isNot'
		| 'contains'
		| 'notContains'
		| 'isEmpty'
		| 'notEmpty'
		| 'greaterThan'
		| 'lessThan'
	value?: string
}

export interface FieldConditions {
	enabled?: boolean
	action?: 'show' | 'hide'
	logic?: 'all' | 'any'
	rules?: ConditionRule[]
}

export interface ConditionalField {
	_key: string
	name?: string
	label?: string
	conditions?: FieldConditions | null
}

export const slugify = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')

/** The submission key for a field: explicit name, slugified label, _key. */
export const fieldName = (f: {name?: string; label?: string; _key: string}): string =>
	f.name || (f.label ? slugify(f.label) : f._key)

/**
 * Field types that carry an editor-supplied options list.
 *
 * Here rather than in the schema because the renderer and the builder both
 * need it, and this module is the one both can import — it pulls in nothing.
 */
export const OPTION_TYPES = ['select', 'radio', 'checkboxes'] as const

export const hasOptions = (fieldType?: string): boolean =>
	(OPTION_TYPES as readonly string[]).includes(fieldType ?? '')

/**
 * Field types whose control always claims the whole row, whatever an editor
 * sets: a paragraph box, a stack of choices, a consent line, an embed. The
 * renderer, the builder's canvas and the schema's Width field all read this,
 * so the three can't drift into promising a layout the site won't render.
 */
export const FULL_WIDTH_TYPES = [
	'textarea',
	'html',
	'radio',
	'checkboxes',
	'checkbox',
] as const

export const isFullWidthType = (fieldType?: string): boolean =>
	(FULL_WIDTH_TYPES as readonly string[]).includes(fieldType ?? '')

/** One rule against the submitted (or in-progress) values. */
function testRule(rule: ConditionRule, data: Record<string, string>): boolean {
	const value = (data[rule.field ?? ''] ?? '').trim()
	const target = (rule.value ?? '').trim()
	switch (rule.operator) {
		case 'isNot':
			return value !== target
		case 'contains':
			return value.toLowerCase().includes(target.toLowerCase())
		case 'notContains':
			return !value.toLowerCase().includes(target.toLowerCase())
		case 'isEmpty':
			return value === ''
		case 'notEmpty':
			return value !== ''
		case 'greaterThan':
			return parseFloat(value) > parseFloat(target)
		case 'lessThan':
			return parseFloat(value) < parseFloat(target)
		case 'is':
		default:
			return value === target
	}
}

/**
 * Whether a field is visible given the current values. A field with no
 * enabled conditions is always visible. `action: 'show'` reveals the field
 * when the rules pass; `'hide'` removes it when they do. `logic` decides
 * whether every rule must pass or any one is enough.
 */
export function isFieldVisible(
	field: ConditionalField,
	data: Record<string, string>,
): boolean {
	const c = field.conditions
	if (!c?.enabled || !c.rules?.length) return true
	const results = c.rules.map((rule) => testRule(rule, data))
	const met = c.logic === 'any' ? results.some(Boolean) : results.every(Boolean)
	return (c.action ?? 'show') === 'show' ? met : !met
}

/**
 * Icons a submit button may carry. The plugin stores the name; the site's
 * renderer decides what to draw for it — a Studio plugin has no business
 * shipping an icon set the host has to match. Keep the two in step: an
 * unknown name simply renders no icon.
 */
export const SUBMIT_ICONS = [
	'arrowRight',
	'send',
	'mail',
	'check',
	'download',
	'externalLink',
] as const

export type SubmitIcon = (typeof SUBMIT_ICONS)[number]
