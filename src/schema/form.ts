import {EnvelopeIcon} from '@sanity/icons/Envelope'
import {LinkIcon} from '@sanity/icons/Link'
import {defineArrayMember, defineField, defineType} from 'sanity'
import {FormFieldsInput} from '../builder/FormFieldsInput'
import {createDestinationInput} from '../inputs/DestinationInput'
import {SubmitIconInput} from '../inputs/SubmitIconInput'
import {fieldName} from '../shared'

/**
 * A reusable form: build it once, reference it from any page block. The
 * submission pipeline (see ../server) re-reads this document server-side, so
 * validation rules always come from here — never from what a browser sent.
 *
 * Merge tags — usable in notification to/reply-to/subject/body:
 *   {field:name}   a submitted value, by field name
 *   {all_fields}   every answer, as a table (html) or lines (text)
 *   {form:title}   this form's title
 */

const MERGE_TAG_HINT =
	'Merge tags work here: {field:email}, {all_fields}, {form:title}.'

/**
 * The confirmation message — Portable Text rather than a plain string, so a
 * thank-you can carry a second paragraph, a bold line, a bulleted list of
 * what happens next, or a link to somewhere useful.
 *
 * Deliberately narrow: paragraphs, one heading level, lists, bold/italic and
 * links. A confirmation panel is a few lines on a coloured card, and the
 * wider a block set is the more ways there are for it to look wrong there.
 * The type is declared inline, not as a named `richText`, because a plugin
 * that claims common type names collides with its host — this studio has a
 * `richText` of its own.
 */
const messageBlocks = [
	defineArrayMember({
		type: 'image',
		options: {hotspot: true},
		fields: [
			defineField({
				name: 'alt',
				title: 'Alternative text',
				type: 'string',
				description: 'Describes the image for screen readers and search.',
			}),
		],
	}),
	defineArrayMember({
		type: 'block',
		styles: [
			{title: 'Paragraph', value: 'normal'},
			{title: 'Heading', value: 'h3'},
		],
		lists: [
			{title: 'Bulleted', value: 'bullet'},
			{title: 'Numbered', value: 'number'},
		],
		marks: {
			decorators: [
				{title: 'Bold', value: 'strong'},
				{title: 'Italic', value: 'em'},
			],
			annotations: [
				{
					name: 'link',
					type: 'object',
					title: 'Link',
					icon: LinkIcon,
					fields: [
						defineField({
							name: 'href',
							title: 'Link',
							type: 'string',
							description:
								'A full web address (https://…), an email (mailto:…), or a path on this site (/contact).',
							validation: (rule) => rule.required(),
						}),
						defineField({
							name: 'newTab',
							title: 'Open in a new tab',
							type: 'boolean',
							initialValue: false,
						}),
					],
				},
			],
		},
	}),
]

export interface FormTypeOptions {
	/**
	 * Document types the confirmation's page picker may point at. A plugin
	 * cannot know what the host calls its pages, so the host says.
	 */
	pageTypes: string[]
}

export const formType = ({pageTypes}: FormTypeOptions) =>
	defineType({
	name: 'form',
	title: 'Form',
	type: 'document',
	icon: EnvelopeIcon,
	// Label and icon are one control, so they share a row.
	fieldsets: [{name: 'submit', title: 'Submit button', options: {columns: 2}}],
	fields: [
		defineField({
			name: 'title',
			title: 'Form title',
			type: 'string',
			description: 'Internal name for this form (also used in submission emails).',
			validation: (rule) => rule.required(),
		}),
		defineField({
			name: 'intro',
			title: 'Intro text',
			type: 'text',
			rows: 3,
			description: 'Optional text shown above the form fields.',
		}),
		defineField({
			name: 'fields',
			title: 'Fields',
			type: 'array',
			of: [defineArrayMember({type: 'formField'})],
			components: {input: FormFieldsInput},
			validation: (rule) =>
				rule.min(1).custom((fields) => {
					/**
					 * Two fields deriving the same submission key is silent data
					 * loss — the browser posts one value under that name, so the
					 * second answer is merged into the first and the submission
					 * records one where the visitor gave two. The builder assigns
					 * unique keys as fields are added; this catches a collision
					 * made any other way (a rename, a paste, an import).
					 */
					const items = (fields ?? []) as Array<{
						_key: string
						name?: string
						label?: string
						fieldType?: string
					}>
					const seen = new Map<string, string>()
					for (const item of items) {
						if (item.fieldType === 'html') continue
						const key = fieldName(item)
						if (!key) continue
						const first = seen.get(key)
						if (first)
							return `“${item.label || key}” and “${first}” would both be submitted as “${key}”. Give one a different label, or set its Field name.`
						seen.set(key, item.label || key)
					}
					return true
				}),
		}),
		defineField({
			name: 'submitLabel',
			title: 'Submit button',
			type: 'string',
			fieldset: 'submit',
			initialValue: 'Submit',
		}),
		defineField({
			name: 'submitIcon',
			title: 'Icon',
			type: 'string',
			fieldset: 'submit',
			description: 'Optional, shown after the label.',
			components: {input: SubmitIconInput},
		}),
		defineField({
			name: 'confirmation',
			title: 'Confirmation',
			type: 'object',
			description: 'What the visitor sees after submitting.',
			options: {columns: 1},
			fields: [
				defineField({
					name: 'type',
					title: 'After submitting',
					type: 'string',
					initialValue: 'message',
					options: {
						// Two choices, not three: "redirect to a URL" and "go to a
						// page" were one thing — leaving the page — asked twice.
						// Where they go is a destination, not a second decision.
						list: [
							{title: 'Show message', value: 'message'},
							{title: 'Redirect to', value: 'redirect'},
						],
						layout: 'radio',
					},
				}),
				defineField({
					name: 'message',
					title: 'Message',
					type: 'array',
					of: messageBlocks,
					description: 'Shown in place of the form once it has been sent.',
					hidden: ({parent}) => (parent?.type ?? 'message') !== 'message',
				}),
				defineField({
					name: 'destination',
					title: 'Go to',
					type: 'object',
					description:
						"Search this site's pages, or paste a web address. A page is stored as a reference, so it follows the page if its address changes.",
					components: {input: createDestinationInput(pageTypes)},
					hidden: ({parent}) => parent?.type !== 'redirect',
					fields: [
						defineField({
							name: 'page',
							title: 'Page',
							type: 'reference',
							to: pageTypes.map((type) => ({type})),
						}),
						defineField({
							name: 'url',
							title: 'Web address',
							type: 'string',
						}),
					],
				}),
			],
			validation: (rule) =>
				rule.custom((value) => {
					const confirmation = value as
						| {type?: string; destination?: {page?: unknown; url?: string}}
						| undefined
					if (confirmation?.type !== 'redirect') return true
					const {page, url} = confirmation.destination ?? {}
					return page || url ? true : 'Choose where to send the visitor.'
				}),
		}),
		defineField({
			name: 'notifications',
			title: 'Email notifications',
			type: 'array',
			description:
				'Each entry is one email sent per submission — an admin alert, an autoresponder to the visitor, a copy to sales. With none configured, a standard alert goes to the default recipient in Form settings.',
			of: [
				defineArrayMember({
					type: 'object',
					name: 'formNotification',
					fields: [
						defineField({
							name: 'title',
							title: 'Name',
							type: 'string',
							description: 'Internal label — "Admin alert", "Autoresponder"…',
							validation: (rule) => rule.required(),
						}),
						defineField({
							name: 'enabled',
							title: 'Enabled',
							type: 'boolean',
							initialValue: true,
						}),
						defineField({
							name: 'to',
							title: 'To',
							type: 'string',
							description: `Recipient email. ${MERGE_TAG_HINT} — {field:email} makes this an autoresponder. Empty falls back to the default recipient in Form settings.`,
						}),
						defineField({
							name: 'replyTo',
							title: 'Reply-To',
							type: 'string',
							description: `Optional. ${MERGE_TAG_HINT} Empty auto-detects the first answer that looks like an email.`,
						}),
						defineField({
							name: 'subject',
							title: 'Subject',
							type: 'string',
							description: `${MERGE_TAG_HINT} Empty: "New {form:title} submission".`,
						}),
						defineField({
							name: 'body',
							title: 'Body',
							type: 'text',
							rows: 6,
							description: `${MERGE_TAG_HINT} Empty sends the standard all-answers table.`,
						}),
					],
					preview: {
						select: {title: 'title', to: 'to', enabled: 'enabled'},
						prepare({title, to, enabled}) {
							return {
								title: `${enabled === false ? '○ ' : '● '}${title || 'Notification'}`,
								subtitle: to || 'Default recipient',
							}
						},
					},
				}),
			],
		}),
	],
	preview: {
		select: {title: 'title', fields: 'fields'},
		prepare({title, fields}) {
			const count = Array.isArray(fields) ? fields.length : 0
			return {
				title: title || 'Untitled form',
				subtitle: `${count} field${count === 1 ? '' : 's'}`,
			}
		},
	},
	})
