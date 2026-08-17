import {CogIcon} from '@sanity/icons/Cog'
import {EnvelopeIcon} from '@sanity/icons/Envelope'
import {InboxIcon} from '@sanity/icons/Inbox'
import type {StructureBuilder} from 'sanity/structure'

/**
 * The plugin's sidebar group, for the consumer's own structure callback —
 * a plugin cannot reach into the structureTool config, so this follows the
 * convention of exporting a helper the consumer places where they want it:
 *
 *   structureTool({structure: (S) => S.list().items([
 *     formsStructureItem(S),
 *     ...S.documentTypeListItems().filter((item) =>
 *       !FORM_TYPES.includes(item.getId() ?? '')),
 *   ])})
 */

/** The document types this plugin owns — for filtering the default lists. */
export const FORM_TYPES = ['form', 'formSubmission', 'formSettings']

export const formsStructureItem = (S: StructureBuilder) =>
	S.listItem()
		.title('Forms')
		.icon(EnvelopeIcon)
		.child(
			S.list()
				.title('Forms')
				.items([
					S.documentTypeListItem('form').title('Forms').icon(EnvelopeIcon),
					S.listItem()
						.title('Submissions')
						.icon(InboxIcon)
						.child(
							S.documentTypeList('formSubmission')
								.title('Submissions')
								.defaultOrdering([{field: 'submittedAt', direction: 'desc'}]),
						),
					S.listItem()
						.title('Settings')
						.icon(CogIcon)
						.child(
							S.document()
								.schemaType('formSettings')
								.documentId('formSettings')
								.title('Form settings'),
						),
				]),
		)
