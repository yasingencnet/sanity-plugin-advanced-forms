import {InboxIcon} from '@sanity/icons/Inbox'
import {defineArrayMember, defineField, defineType} from 'sanity'

/**
 * One received submission. Created only by the server handler (../server),
 * never by editors — everything but the triage status is read-only.
 *
 * The handler writes these under the `formSubmission.` id path: documents
 * with a `.` in their _id are invisible to unauthenticated clients, so
 * submissions stay private even on a public dataset.
 */
export const formSubmission = defineType({
	name: 'formSubmission',
	title: 'Form submission',
	type: 'document',
	icon: InboxIcon,
	fields: [
		defineField({
			name: 'formTitle',
			title: 'Form',
			type: 'string',
			readOnly: true,
		}),
		defineField({
			name: 'form',
			title: 'Form document',
			type: 'reference',
			to: [{type: 'form'}],
			weak: true,
			readOnly: true,
		}),
		defineField({
			name: 'submittedAt',
			title: 'Submitted at',
			type: 'datetime',
			readOnly: true,
		}),
		defineField({
			name: 'status',
			title: 'Status',
			type: 'string',
			initialValue: 'pending',
			options: {
				list: [
					{title: 'Pending (unread)', value: 'pending'},
					{title: 'Read', value: 'read'},
					{title: 'Spam', value: 'spam'},
				],
				layout: 'radio',
				direction: 'horizontal',
			},
		}),
		defineField({
			name: 'fields',
			title: 'Answers',
			type: 'array',
			readOnly: true,
			of: [
				defineArrayMember({
					type: 'object',
					name: 'submissionField',
					fields: [
						defineField({name: 'key', title: 'Field', type: 'string'}),
						defineField({name: 'label', title: 'Label', type: 'string'}),
						defineField({name: 'value', title: 'Value', type: 'text'}),
					],
					preview: {
						select: {key: 'key', label: 'label', subtitle: 'value'},
						prepare({key, label, subtitle}) {
							return {title: label || key || 'Field', subtitle}
						},
					},
				}),
			],
		}),
	],
	orderings: [
		{
			title: 'Newest first',
			name: 'submittedDesc',
			by: [{field: 'submittedAt', direction: 'desc'}],
		},
	],
	preview: {
		select: {formTitle: 'formTitle', submittedAt: 'submittedAt', status: 'status'},
		prepare({formTitle, submittedAt, status}) {
			const date = submittedAt
				? new Date(submittedAt).toLocaleString('en-US', {
						month: 'short',
						day: 'numeric',
						year: 'numeric',
						hour: '2-digit',
						minute: '2-digit',
					})
				: 'Unknown date'
			const badge = status === 'spam' ? '⚠ ' : status === 'read' ? '✓ ' : '● '
			return {title: `${badge}${formTitle || 'Submission'}`, subtitle: date}
		},
	},
})
