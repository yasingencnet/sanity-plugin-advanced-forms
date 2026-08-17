import {InboxIcon} from '@sanity/icons/Inbox'
import {definePlugin, type Tool} from 'sanity'
import {formType} from './schema/form'
import {formField} from './schema/formField'
import {formSettings} from './schema/formSettings'
import {formSubmission} from './schema/formSubmission'
import {SubmissionsTool} from './tool/SubmissionsTool'

export {FORM_TYPES, formsStructureItem} from './structure'
export {OPTION_TYPES} from './schema/formField'

export interface AdvancedFormsConfig {
	/**
	 * Show the Submissions inbox in the Studio navbar. Default true; turn it
	 * off if the structure item's list is enough.
	 */
	submissionsTool?: boolean
	/**
	 * Document types a confirmation may send the visitor to. Defaults to
	 * `['page']` — override when the host calls its pages something else.
	 */
	pageTypes?: string[]
}

/**
 * Advanced forms for Sanity: a form-builder document with a flexible field
 * palette, a submissions store + inbox tool, and (via
 * `sanity-plugin-advanced-forms/server`) a framework-agnostic submission
 * handler that validates, stores, forwards and emails through Mailgun.
 *
 *   plugins: [advancedForms()]
 *
 * The plugin cannot place items in the consumer's structure — add
 * `formsStructureItem(S)` to your own structure callback, and filter
 * `FORM_TYPES` out of the automatic document lists.
 */
export const advancedForms = definePlugin<AdvancedFormsConfig | void>((config) => {
	const {submissionsTool = true, pageTypes = ['page']} = config ?? {}

	const tools: Tool[] = submissionsTool
		? [
				{
					name: 'form-submissions',
					title: 'Submissions',
					icon: InboxIcon,
					component: SubmissionsTool,
				},
			]
		: []

	return {
		name: 'sanity-plugin-advanced-forms',
		schema: {
			types: [formType({pageTypes}), formField, formSubmission, formSettings],
		},
		tools,
		document: {
			// Submissions and the settings singleton are created by the server
			// and the structure item — not from the global "Create new" menu.
			newDocumentOptions: (prev, {creationContext}) =>
				creationContext.type === 'global'
					? prev.filter(
							(template) =>
								!['formSubmission', 'formSettings'].includes(template.templateId),
						)
					: prev,
		},
	}
})
