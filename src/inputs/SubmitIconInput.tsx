import {Button, Flex, Text} from '@sanity/ui'
import {Tooltip} from '@sanity/ui/tooltip'
import {useCallback} from 'react'
import {set, unset, type StringInputProps} from 'sanity'
import {SUBMIT_ICONS, type SubmitIcon} from '../shared'

/**
 * Picks the submit button's icon by showing the icons.
 *
 * A dropdown of the words "Paper plane / Envelope / Checkmark" asks an editor
 * to imagine the result; a row of the actual glyphs just shows it. The
 * artwork is Lucide's (MIT), traced here so the Studio draws exactly what a
 * Lucide-rendering site draws — an approximation from another icon set would
 * make this control a lie.
 */

type IconPath = {d: string} | {rect: [x: string, y: string, w: string, h: string, rx: string]}

/** Lucide 0.x path data — arrow-right, send, mail, check, download, external-link. */
const ART: Record<SubmitIcon, {label: string; paths: IconPath[]}> = {
	arrowRight: {
		label: 'Arrow',
		paths: [{d: 'M5 12h14'}, {d: 'm12 5 7 7-7 7'}],
	},
	send: {
		label: 'Paper plane',
		paths: [
			{
				d: 'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z',
			},
			{d: 'm21.854 2.147-10.94 10.939'},
		],
	},
	mail: {
		label: 'Envelope',
		paths: [
			{d: 'm22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7'},
			{rect: ['2', '4', '20', '16', '2']},
		],
	},
	check: {
		label: 'Checkmark',
		paths: [{d: 'M20 6 9 17l-5-5'}],
	},
	download: {
		label: 'Download',
		paths: [
			{d: 'M12 15V3'},
			{d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'},
			{d: 'm7 10 5 5 5-5'},
		],
	},
	externalLink: {
		label: 'External link',
		paths: [
			{d: 'M15 3h6v6'},
			{d: 'M10 14 21 3'},
			{d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'},
		],
	},
}

function Glyph({icon}: {icon: SubmitIcon}): React.JSX.Element {
	return (
		<svg
			width="18"
			height="18"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{ART[icon].paths.map((path, i) =>
				'd' in path ? (
					<path key={i} d={path.d} />
				) : (
					<rect
						key={i}
						x={path.rect[0]}
						y={path.rect[1]}
						width={path.rect[2]}
						height={path.rect[3]}
						rx={path.rect[4]}
					/>
				),
			)}
		</svg>
	)
}

export function SubmitIconInput(props: StringInputProps): React.JSX.Element {
	const {onChange, readOnly, value} = props

	const pick = useCallback(
		(icon: SubmitIcon | null) => {
			// Clicking the chosen icon again clears it — the same gesture both
			// ways, so "no icon" needs no separate button.
			onChange(icon && icon !== value ? set(icon) : unset())
		},
		[onChange, value],
	)

	return (
		<Flex gap={1} wrap="wrap">
			{SUBMIT_ICONS.map((icon) => {
				const selected = value === icon
				return (
					<Tooltip
						key={icon}
						content={
							<Text size={1}>
								{selected ? `${ART[icon].label} — click to remove` : ART[icon].label}
							</Text>
						}
						placement="top"
						portal
					>
						<Button
							mode={selected ? 'default' : 'ghost'}
							tone={selected ? 'primary' : 'default'}
							padding={3}
							disabled={readOnly}
							aria-pressed={selected}
							aria-label={ART[icon].label}
							onClick={() => pick(icon)}
						>
							<Flex align="center" justify="center">
								<Glyph icon={icon} />
							</Flex>
						</Button>
					</Tooltip>
				)
			})}
		</Flex>
	)
}
