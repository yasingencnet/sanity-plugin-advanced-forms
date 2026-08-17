import {Select} from '@sanity/ui'
import {useCallback} from 'react'
import {set, unset, useFormValue, type StringInputProps} from 'sanity'
import {fieldName} from '../shared'

/**
 * Picks the field a conditional rule watches — a dropdown of the form's
 * other fields rather than a free-typed name, so a rule can't silently
 * point at nothing. Reads the live document, so a field added a moment
 * ago is already in the list.
 */

interface FieldStub {
	_key: string
	name?: string
	label?: string
	fieldType?: string
}

export function ConditionTargetInput(props: StringInputProps): React.JSX.Element {
	const fields = (useFormValue(['fields']) as FieldStub[] | undefined) ?? []

	const options = fields
		.filter((field) => !['html'].includes(field.fieldType ?? ''))
		.map((field) => ({
			value: fieldName(field),
			title: field.label || field.name || field._key,
		}))

	const handleChange = useCallback(
		(event: React.ChangeEvent<HTMLSelectElement>) => {
			const next = event.currentTarget.value
			props.onChange(next ? set(next) : unset())
		},
		[props],
	)

	return (
		<Select value={props.value ?? ''} onChange={handleChange}>
			<option value="">Pick a field…</option>
			{options.map((option) => (
				<option key={option.value} value={option.value}>
					{option.title}
				</option>
			))}
		</Select>
	)
}
