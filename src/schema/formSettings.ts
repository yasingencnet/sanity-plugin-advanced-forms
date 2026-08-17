import {CogIcon} from '@sanity/icons/Cog'
import {defineField, defineType} from 'sanity'

/**
 * Site-wide form delivery settings — one document (`_id: "formSettings"`).
 *
 * One object per integration, so each provider is a self-contained section
 * and adding another (Zapier, Mailchimp…) is a new object field plus its
 * pipeline step — no field-name collisions, no migrations of what exists.
 *
 * Lives in the plugin rather than the consumer's site settings so the whole
 * form system travels between projects as a unit. API keys are NOT here on
 * purpose: secrets belong in the server environment, and this document is
 * readable by every Studio member.
 */
export const formSettings = defineType({
	name: 'formSettings',
	title: 'Form settings',
	type: 'document',
	icon: CogIcon,
	fields: [
		defineField({
			name: 'mailgun',
			title: 'Email notifications (Mailgun)',
			type: 'object',
			description:
				'Submissions are emailed through Mailgun. The API key lives in the server environment (MAILGUN_API_KEY), not here.',
			fieldsets: [
				{
					name: 'advanced',
					title: 'Advanced',
					options: {collapsible: true, collapsed: true},
				},
			],
			fields: [
				defineField({
					name: 'enabled',
					title: 'Send email notifications',
					type: 'boolean',
					initialValue: false,
					description:
						'Master switch. Off, submissions are still stored — just not emailed.',
				}),
				defineField({
					name: 'defaultToEmail',
					title: 'Default recipient email',
					type: 'string',
					validation: (rule) => rule.email(),
					description: 'Where submissions go unless a form sets its own override.',
				}),
				defineField({
					name: 'domain',
					title: 'Mailgun domain',
					type: 'string',
					description: 'The sending domain configured in Mailgun, e.g. mg.example.com',
				}),
				defineField({
					name: 'fromEmail',
					title: 'From email',
					type: 'string',
					validation: (rule) => rule.email(),
					description: 'Sender address — must belong to the Mailgun domain.',
				}),
				defineField({
					name: 'fromName',
					title: 'From name',
					type: 'string',
				}),
				defineField({
					name: 'region',
					title: 'Mailgun region',
					type: 'string',
					fieldset: 'advanced',
					initialValue: 'us',
					options: {
						list: [
							{title: 'US', value: 'us'},
							{title: 'EU', value: 'eu'},
						],
						layout: 'radio',
						direction: 'horizontal',
					},
					description: 'Leave on US unless the Mailgun account is EU-hosted.',
				}),
				defineField({
					name: 'tag',
					title: 'Mailgun tag',
					type: 'string',
					fieldset: 'advanced',
					description: 'Optional — tags outgoing notifications in Mailgun analytics.',
				}),
			],
		}),
		// Future integrations slot in beside Mailgun as their own objects:
		// zapier {enabled, webhookUrl…}, mailchimp {enabled, audienceId…}.
	],
	preview: {
		prepare: () => ({title: 'Form settings'}),
	},
})
