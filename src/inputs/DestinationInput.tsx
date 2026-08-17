import {Autocomplete} from '@sanity/ui/autocomplete'
import {Badge, Button, Card, Flex, Stack, Text} from '@sanity/ui'
import {useCallback, useEffect, useRef, useState} from 'react'
import {set, unset, useClient, type ObjectInputProps} from 'sanity'

/**
 * Where a form sends the visitor: one field, either kind of destination.
 *
 * Asking twice — a page picker and a URL box, with a rule about which wins —
 * makes the editor answer a question they don't have ("is this internal?")
 * before the one they do ("where does this go?"). So there is a single line:
 * type to search this site's pages, or paste an address. What is stored still
 * differs, and deliberately: a page is a reference, which follows the page
 * through a rename, while an address is text, which cannot.
 */

const API_VERSION = '2025-02-19'

interface DestinationValue {
	page?: {_type: 'reference'; _ref: string; _weak?: boolean}
	url?: string
}

interface PageHit {
	_id: string
	_type: string
	title?: string
	slug?: string
}

const URL_PATTERN = /^(https?:\/\/|\/|#|mailto:|tel:)/i

const publishedId = (id: string) => id.replace(/^drafts\./, '')

/** The input is built per plugin config, because only the host knows its page types. */
export function createDestinationInput(pageTypes: string[]) {
	const SEARCH = `*[_type in $types && defined(slug.current) && (title match $q || slug.current match $q)]{
		_id, _type, title, "slug": slug.current
	}[0...10]`

	return function DestinationInput(props: ObjectInputProps): React.JSX.Element {
		const {onChange, readOnly} = props
		const value = props.value as DestinationValue | undefined
		const client = useClient({apiVersion: API_VERSION})

		const [options, setOptions] = useState<Array<{value: string}>>([])
		const [page, setPage] = useState<PageHit | null>(null)
		const hits = useRef<Map<string, PageHit | {url: string}>>(new Map())
		const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

		// Resolve the referenced page so the filled state can name it.
		const ref = value?.page?._ref
		useEffect(() => {
			if (!ref) {
				setPage(null)
				return
			}
			let cancelled = false
			client
				.fetch<PageHit | null>(
					`*[_id in [$id, "drafts." + $id]][0]{_id, _type, title, "slug": slug.current}`,
					{id: ref},
				)
				.then((doc) => {
					if (!cancelled) setPage(doc)
				})
			return () => {
				cancelled = true
			}
		}, [client, ref])

		const handleQueryChange = useCallback(
			(query: string | null) => {
				if (debounce.current) clearTimeout(debounce.current)
				if (!query) {
					setOptions([])
					return
				}
				debounce.current = setTimeout(async () => {
					const next: Array<{value: string}> = []
					hits.current.clear()

					// Anything that reads as an address is offered as itself, so a
					// paste needs no second thought.
					if (URL_PATTERN.test(query)) {
						hits.current.set(`url:${query}`, {url: query})
						next.push({value: `url:${query}`})
					}

					try {
						const found = await client.fetch<PageHit[]>(SEARCH, {
							types: pageTypes,
							q: `${query}*`,
						})
						const seen = new Set<string>()
						for (const hit of found) {
							const id = publishedId(hit._id)
							if (seen.has(id)) continue
							seen.add(id)
							hits.current.set(`doc:${id}`, {...hit, _id: id})
							next.push({value: `doc:${id}`})
						}
					} catch {
						// A failed search leaves whatever the address branch found.
					}
					setOptions(next)
				}, 250)
			},
			[client],
		)

		const handleSelect = useCallback(
			(selected: string) => {
				const hit = hits.current.get(selected)
				if (!hit) return
				// One destination at a time: setting either clears the other, so
				// nothing has to arbitrate between them later.
				if ('url' in hit) {
					onChange([set(hit.url, ['url']), unset(['page'])])
				} else {
					onChange([
						set({_type: 'reference', _ref: hit._id, _weak: true}, ['page']),
						unset(['url']),
					])
				}
			},
			[onChange],
		)

		const renderOption = useCallback((option: {value: string}) => {
			const hit = hits.current.get(option.value)
			if (!hit) return <></>
			if ('url' in hit) {
				return (
					<Card as="button" padding={3} radius={2}>
						<Flex align="center" gap={3}>
							<Text size={1} muted>
								↗
							</Text>
							<Text size={1} textOverflow="ellipsis">
								Go to <strong>{hit.url}</strong>
							</Text>
						</Flex>
					</Card>
				)
			}
			return (
				<Card as="button" padding={3} radius={2}>
					<Flex align="center" gap={3}>
						<Stack gap={2} flex={1}>
							<Text size={1} weight="medium" textOverflow="ellipsis">
								{hit.title ?? '(untitled)'}
							</Text>
							<Text size={0} muted textOverflow="ellipsis">
								/{hit.slug}
							</Text>
						</Stack>
						<Badge tone="primary">{hit._type}</Badge>
					</Flex>
				</Card>
			)
		}, [])

		const clear = useCallback(
			() => onChange([unset(['page']), unset(['url'])]),
			[onChange],
		)

		// Chosen: one line naming the destination, with a way out.
		if (value?.page || value?.url) {
			const internal = Boolean(value.page)
			return (
				<Card padding={2} paddingLeft={3} radius={2} border tone="transparent">
					<Flex align="center" gap={3}>
						<Text size={1} muted>
							{internal ? '›' : '↗'}
						</Text>
						<Text size={1} weight={internal ? 'medium' : undefined} textOverflow="ellipsis">
							{internal ? (page?.title ?? '…') : value.url}
						</Text>
						{internal && page?.slug && (
							<Text size={1} muted textOverflow="ellipsis">
								/{page.slug}
							</Text>
						)}
						<Flex flex={1} justify="flex-end">
							<Button
								mode="bleed"
								fontSize={1}
								padding={2}
								text="Change"
								disabled={readOnly}
								onClick={clear}
							/>
						</Flex>
					</Flex>
				</Card>
			)
		}

		return (
			<Autocomplete
				id={props.id}
				options={options}
				onQueryChange={handleQueryChange}
				onSelect={handleSelect}
				renderOption={renderOption}
				filterOption={() => true}
				placeholder="Search this site's pages, or paste an address"
				openButton={false}
				readOnly={readOnly}
				fontSize={1}
			/>
		)
	}
}
