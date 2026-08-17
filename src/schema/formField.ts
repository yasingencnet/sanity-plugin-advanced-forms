import {defineArrayMember, defineField, defineType} from 'sanity'
import {ConditionTargetInput} from '../inputs/ConditionTargetInput'
import {entryFor} from '../builder/palette'
import {OPTION_TYPES, hasOptions, isFullWidthType} from '../shared'

/**
 * One field of a form — the modular unit the whole plugin is built around.
 *
 * The palette covers the Gravity-Forms staples: free text in five flavours
 * (text, email, tel, url, number), textarea, choice fields driven by an
 * editor-supplied options list (select, radio, checkboxes), a single consent
 * checkbox, date, a hidden field for tracking values, and a raw-HTML escape
 * hatch for third-party widgets (Turnstile, reCAPTCHA…).
 *
 * A field's submission key is the slugified label unless the editor sets an
 * explicit Field name — the override exists so integrations that key on
 * field names survive label rewording.
 */

export {OPTION_TYPES}

/** Field types that render no visible label of their own. */
const UNLABELLED = ['html', 'hidden'] as const

const unlabelled = (t?: string) => (UNLABELLED as readonly string[]).includes(t ?? '')

/** Field types that can carry text-length limits. */
const LENGTH_TYPES = ['text', 'textarea']

/** Field types that can carry a min/max range (numeric or date). */
const RANGE_TYPES = ['number', 'date']

export const formField = defineType({
	name: 'formField',
	title: 'Form field',
	type: 'object',
	fieldsets: [
		{
			name: 'validation',
			title: 'Validation',
			options: {collapsible: true, collapsed: true},
		},
		{
			name: 'conditions',
			title: 'Conditional logic',
			options: {collapsible: true, collapsed: true},
		},
	],
	fields: [
		defineField({
			name: 'fieldType',
			title: 'Field type',
			type: 'string',
			initialValue: 'text',
			description: 'What kind of answer this field collects.',
			options: {
				// The same plain names the builder's palette uses — see
				// builder/palette.ts, which is where a new type is introduced.
				list: [
					{title: 'Short text — one line', value: 'text'},
					{title: 'Long text — a paragraph', value: 'textarea'},
					{title: 'Email address', value: 'email'},
					{title: 'Phone number', value: 'tel'},
					{title: 'Number', value: 'number'},
					{title: 'Website link', value: 'url'},
					{title: 'Date', value: 'date'},
					{title: 'Dropdown — pick one', value: 'select'},
					{title: 'Multiple choice — pick one', value: 'radio'},
					{title: 'Checkboxes — pick several', value: 'checkboxes'},
					{title: 'Agreement box — a single tick', value: 'checkbox'},
					{title: 'Hidden value', value: 'hidden'},
					{title: 'Embed code — reCAPTCHA, Turnstile…', value: 'html'},
				],
			},
			validation: (rule) => rule.required(),
		}),
		defineField({
			name: 'label',
			title: 'Label',
			type: 'string',
			description:
				'Shown above the field. For a single checkbox this is the text beside the box.',
			hidden: ({parent}) => unlabelled(parent?.fieldType),
			validation: (rule) =>
				rule.custom((value, context) => {
					const parent = context.parent as {fieldType?: string} | undefined
					if (unlabelled(parent?.fieldType)) return true
					return value ? true : 'Required'
				}),
		}),
		defineField({
			name: 'name',
			title: 'Field name (optional)',
			type: 'string',
			description:
				'The key this answer is stored and forwarded under. Leave empty to derive it from the label. Set it when an integration depends on a stable name.',
			hidden: ({parent}) => parent?.fieldType === 'html',
			validation: (rule) =>
				rule.custom((value, context) => {
					const parent = context.parent as {fieldType?: string} | undefined
					if (parent?.fieldType === 'hidden' && !value)
						return 'A hidden field needs a name.'
					if (value && !/^[a-z0-9][a-z0-9-_]*$/.test(value))
						return 'Lowercase letters, digits, dashes and underscores only.'
					return true
				}),
		}),
		defineField({
			name: 'placeholder',
			title: 'Placeholder',
			type: 'string',
			hidden: ({parent}) =>
				['html', 'hidden', 'checkbox', 'checkboxes', 'radio'].includes(
					parent?.fieldType ?? '',
				),
		}),
		defineField({
			name: 'required',
			title: 'Required',
			type: 'boolean',
			initialValue: false,
			hidden: ({parent}) => unlabelled(parent?.fieldType),
		}),
		defineField({
			name: 'width',
			title: 'Width',
			type: 'string',
			initialValue: 'half',
			options: {
				list: [
					{title: 'Half — sits beside the next field', value: 'half'},
					{title: 'Full — takes its own row', value: 'full'},
				],
				layout: 'radio',
			},
			// Hidden fields render nothing, and the types in FULL_WIDTH_TYPES
			// always take the row — offering the choice there would promise a
			// layout the site does not render.
			hidden: ({parent}) =>
				parent?.fieldType === 'hidden' || isFullWidthType(parent?.fieldType),
		}),
		defineField({
			name: 'options',
			title: 'Options',
			type: 'array',
			of: [{type: 'string'}],
			description: 'One entry per choice.',
			hidden: ({parent}) => !hasOptions(parent?.fieldType),
			validation: (rule) =>
				rule.custom((value, context) => {
					const parent = context.parent as {fieldType?: string} | undefined
					if (!hasOptions(parent?.fieldType)) return true
					return value && value.length > 0 ? true : 'Add at least one option.'
				}),
		}),
		defineField({
			name: 'defaultValue',
			title: 'Default value',
			type: 'string',
			description:
				'Pre-filled value. For a hidden field this is what gets submitted.',
			hidden: ({parent}) =>
				['html', 'checkbox', 'checkboxes'].includes(parent?.fieldType ?? ''),
		}),
		defineField({
			name: 'phoneFormat',
			title: 'Phone format',
			type: 'string',
			fieldset: 'validation',
			initialValue: 'us',
			hidden: ({parent}) => parent?.fieldType !== 'tel',
			options: {
				list: [
					{title: 'US — (XXX) XXX-XXXX', value: 'us'},
					{title: 'International (+XX…)', value: 'international'},
					{title: 'Custom regex', value: 'custom'},
				],
				layout: 'radio',
			},
		}),
		defineField({
			name: 'customPattern',
			title: 'Custom regex pattern',
			type: 'string',
			fieldset: 'validation',
			description:
				'JavaScript regex without delimiters, e.g. ^\\+?[\\d\\s\\-]{7,15}$',
			hidden: ({parent}) =>
				parent?.fieldType !== 'tel' || parent?.phoneFormat !== 'custom',
		}),
		defineField({
			name: 'pattern',
			title: 'Pattern (regex)',
			type: 'string',
			fieldset: 'validation',
			description:
				'JavaScript regex the value must match, without delimiters — e.g. ^[A-Z]{2}-\\d{4}$',
			hidden: ({parent}) => parent?.fieldType !== 'text',
		}),
		defineField({
			name: 'minLength',
			title: 'Min length (characters)',
			type: 'number',
			fieldset: 'validation',
			validation: (rule) => rule.min(0).integer(),
			hidden: ({parent}) => !LENGTH_TYPES.includes(parent?.fieldType ?? ''),
		}),
		defineField({
			name: 'maxLength',
			title: 'Max length (characters)',
			type: 'number',
			fieldset: 'validation',
			validation: (rule) => rule.min(1).integer(),
			description: 'Textareas show a live character counter.',
			hidden: ({parent}) => !LENGTH_TYPES.includes(parent?.fieldType ?? ''),
		}),
		defineField({
			name: 'min',
			title: 'Minimum',
			type: 'string',
			fieldset: 'validation',
			description: 'A number (e.g. 1) or a date (e.g. 2026-01-31).',
			hidden: ({parent}) => !RANGE_TYPES.includes(parent?.fieldType ?? ''),
		}),
		defineField({
			name: 'max',
			title: 'Maximum',
			type: 'string',
			fieldset: 'validation',
			description: 'A number (e.g. 100) or a date (e.g. 2026-12-31).',
			hidden: ({parent}) => !RANGE_TYPES.includes(parent?.fieldType ?? ''),
		}),
		defineField({
			name: 'validationMessage',
			title: 'Validation error message',
			type: 'string',
			fieldset: 'validation',
			description: "Shown when the value fails this field's validation rules.",
			hidden: ({parent}) =>
				['html', 'hidden', 'checkbox', 'checkboxes', 'radio', 'select'].includes(
					parent?.fieldType ?? '',
				),
		}),
		defineField({
			name: 'customHtml',
			title: 'Embed code',
			type: 'text',
			rows: 4,
			description: 'Paste widget code here (Cloudflare Turnstile, reCAPTCHA, etc.)',
			hidden: ({parent}) => parent?.fieldType !== 'html',
		}),
		defineField({
			name: 'conditions',
			title: 'Conditional logic',
			type: 'object',
			fieldset: 'conditions',
			description:
				'Show or hide this field depending on what the visitor has entered elsewhere.',
			fields: [
				defineField({
					name: 'enabled',
					title: 'Enable conditional logic',
					type: 'boolean',
					initialValue: false,
				}),
				defineField({
					name: 'action',
					title: 'Action',
					type: 'string',
					initialValue: 'show',
					options: {
						list: [
							{title: 'Show this field when…', value: 'show'},
							{title: 'Hide this field when…', value: 'hide'},
						],
						layout: 'radio',
					},
					hidden: ({parent}) => !parent?.enabled,
				}),
				defineField({
					name: 'logic',
					title: 'Rules must match',
					type: 'string',
					initialValue: 'all',
					options: {
						list: [
							{title: 'All rules', value: 'all'},
							{title: 'Any rule', value: 'any'},
						],
						layout: 'radio',
						direction: 'horizontal',
					},
					hidden: ({parent}) => !parent?.enabled,
				}),
				defineField({
					name: 'rules',
					title: 'Rules',
					type: 'array',
					hidden: ({parent}) => !parent?.enabled,
					of: [
						defineArrayMember({
							type: 'object',
							name: 'conditionRule',
							fields: [
								defineField({
									name: 'field',
									title: 'Field',
									type: 'string',
									components: {input: ConditionTargetInput},
									validation: (rule) => rule.required(),
								}),
								defineField({
									name: 'operator',
									title: 'Operator',
									type: 'string',
									initialValue: 'is',
									options: {
										list: [
											{title: 'is', value: 'is'},
											{title: 'is not', value: 'isNot'},
											{title: 'contains', value: 'contains'},
											{title: 'does not contain', value: 'notContains'},
											{title: 'is empty', value: 'isEmpty'},
											{title: 'is not empty', value: 'notEmpty'},
											{title: 'greater than', value: 'greaterThan'},
											{title: 'less than', value: 'lessThan'},
										],
									},
								}),
								defineField({
									name: 'value',
									title: 'Value',
									type: 'string',
									hidden: ({parent}) =>
										['isEmpty', 'notEmpty'].includes(parent?.operator ?? ''),
								}),
							],
							preview: {
								select: {field: 'field', operator: 'operator', value: 'value'},
								prepare({field, operator, value}) {
									return {
										title: `${field ?? '?'} ${operator ?? 'is'} ${value ?? ''}`.trim(),
									}
								},
							},
						}),
					],
				}),
			],
		}),
	],
	preview: {
		select: {
			label: 'label',
			name: 'name',
			fieldType: 'fieldType',
			required: 'required',
			width: 'width',
		},
		prepare({label, name, fieldType, required, width}) {
			// The palette's own word for this type — the dialog opens straight
			// off a card badged with it, so the two have to agree.
			const kind = entryFor(fieldType)?.badge ?? fieldType ?? 'Text'
			if (fieldType === 'html') return {title: 'Embed code', subtitle: kind}
			if (fieldType === 'hidden')
				return {title: name || 'Hidden value', subtitle: kind}
			const fullWidth = isFullWidthType(fieldType) || width === 'full'
			return {
				title: label || 'Untitled field',
				subtitle: `${kind} · ${required ? 'required' : 'optional'} · ${fullWidth ? 'full' : 'half'} width`,
			}
		},
	},
})
