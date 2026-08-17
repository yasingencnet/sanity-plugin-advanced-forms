/**
 * Framework-agnostic form-submission handler: validate against the form
 * document → store a formSubmission in Sanity → optional JSON forward →
 * Mailgun notifications. Spam (honeypot / sub-2s submit) is flagged and
 * stored, never emailed, and never told apart from success in the response.
 *
 * No imports from `sanity` here — this file must run anywhere a Request can
 * be handled: a Cloudflare Worker, an Astro/Next API route, a Node server.
 * Base64 for Mailgun's Basic auth uses btoa, which all of those provide.
 *
 * Wire it to a route like:
 *
 *   const result = await handleFormSubmit(await request.json(), {
 *     projectId, dataset,
 *     writeToken: env.SANITY_API_WRITE_TOKEN,
 *     mailgunApiKey: env.MAILGUN_API_KEY,
 *   })
 *   return Response.json(result.data, {status: result.status})
 */
import {createClient} from '@sanity/client'
import {fieldName, isFieldVisible, type FieldConditions} from '../shared'

export {fieldName} from '../shared'

const API_VERSION = '2025-02-19'

export interface FormSubmitConfig {
	projectId: string
	dataset: string
	/** Token with create permissions — submissions are skipped without it. */
	writeToken?: string
	/** Mailgun API key — notifications are skipped without it. */
	mailgunApiKey?: string
	/** The settings document id. Default: "formSettings". */
	settingsId?: string
	/**
	 * Read token for fetching the form + settings documents. Only needed when
	 * the dataset is private; falls back to an unauthenticated client.
	 */
	readToken?: string
}

export interface HandlerResult {
	status: number
	data: Record<string, unknown>
}

interface FieldDef {
	_key: string
	fieldType: string
	label?: string
	name?: string
	required?: boolean
	options?: string[]
	phoneFormat?: string
	customPattern?: string
	pattern?: string
	validationMessage?: string
	minLength?: number
	maxLength?: number
	min?: string
	max?: string
	conditions?: FieldConditions | null
}

interface NotificationDef {
	_key: string
	title?: string
	enabled?: boolean
	to?: string
	replyTo?: string
	subject?: string
	body?: string
}

interface FormConfig {
	title?: string
	endpoint?: string
	fields?: FieldDef[]
	notifications?: NotificationDef[]
}

/** The formSettings document's `mailgun` section — one object per provider. */
interface MailgunSettings {
	enabled?: boolean
	domain?: string
	region?: 'us' | 'eu'
	fromEmail?: string
	fromName?: string
	defaultToEmail?: string
	tag?: string
}

interface SettingsConfig {
	mailgun?: MailgunSettings | null
}

const humanize = (s: string) =>
	s
		.split(/[-_]/)
		.filter(Boolean)
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(' ')

const escapeHtml = (s: string) =>
	s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;')

/**
 * Strips zero-width characters (Sanity's stega markers among them) so text
 * that passed through a Presentation iframe is never stored or emailed with
 * invisible payloads in it.
 */
const stripZeroWidth = (s: string) => s.replace(/[​‌‍⁠﻿]/g, '')

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const PHONE: Record<string, RegExp> = {
	us: /^(\+1[\s\-.]?)?\(?[2-9]\d{2}\)?[\s\-.]?\d{3}[\s\-.]?\d{4}$/,
	international: /^\+?[\d\s\-()+.]{7,20}$/,
}

export async function handleFormSubmit(
	rawBody: Record<string, unknown>,
	config: FormSubmitConfig,
): Promise<HandlerResult> {
	const body: Record<string, string> = {}
	for (const [k, v] of Object.entries(rawBody ?? {})) {
		if (typeof v === 'string') body[k] = stripZeroWidth(v)
		else if (v != null) body[k] = String(v)
	}

	const {_formId, _formTitle, _honeypot, _timestamp, ...fieldData} = body
	if (!_formId) return {status: 400, data: {ok: false, error: 'Missing form ID.'}}

	// Spam: honeypot filled, or submitted suspiciously fast (<2s after render).
	const honeypotFilled = (_honeypot ?? '').trim() !== ''
	const ts = Number(_timestamp ?? 0)
	const tooFast = ts > 0 && Date.now() - ts < 2000
	const isSpam = honeypotFilled || tooFast

	const {projectId, dataset, settingsId = 'formSettings'} = config

	// The form's own definition is the only validation truth — re-read fresh.
	let formConfig: FormConfig | null = null
	let settings: SettingsConfig | null = null
	try {
		const readClient = createClient({
			projectId,
			dataset,
			apiVersion: API_VERSION,
			token: config.readToken,
			useCdn: false,
		})
		;[formConfig, settings] = await Promise.all([
			readClient.fetch<FormConfig | null>(
				`*[_type == "form" && _id == $id][0]{
					title, endpoint,
					"fields": fields[]{
						_key, fieldType, label, name, required, options,
						phoneFormat, customPattern, pattern, validationMessage,
						minLength, maxLength, min, max,
						conditions{ enabled, action, logic, rules[]{ field, operator, value } }
					},
					notifications[]{ _key, title, enabled, to, replyTo, subject, body }
				}`,
				{id: _formId},
			),
			readClient.fetch<SettingsConfig | null>(
				`*[_id == $settingsId][0]{
					mailgun{ enabled, domain, region, fromEmail, fromName, defaultToEmail, tag }
				}`,
				{settingsId},
			),
		])
	} catch {
		// Non-fatal — the submission is still stored below.
	}

	if (!isSpam && formConfig?.fields?.length) {
		const errors = validate(formConfig.fields, fieldData)
		if (errors) return {status: 422, data: {ok: false, errors}}
	}

	// Store the submission. `formSubmission.` (note the dot): the server
	// generates the suffix, and dotted ids are unreadable without a token —
	// submissions stay private on public datasets.
	if (config.writeToken) {
		try {
			const writeClient = createClient({
				projectId,
				dataset,
				apiVersion: API_VERSION,
				token: config.writeToken,
				useCdn: false,
			})
			const byName = new Map(
				(formConfig?.fields ?? []).map((f) => [fieldName(f), f]),
			)
			const submissionFields = Object.entries(fieldData)
				.filter(([k]) => !k.startsWith('_'))
				.map(([key, value], i) => ({
					_key: `field-${i}`,
					_type: 'submissionField',
					key,
					label: byName.get(key)?.label ?? humanize(key),
					value: String(value),
				}))
			await writeClient.create({
				_id: 'formSubmission.',
				_type: 'formSubmission',
				formTitle: formConfig?.title || _formTitle || 'Unknown form',
				form: {_type: 'reference', _ref: _formId, _weak: true},
				submittedAt: new Date().toISOString(),
				status: isSpam ? 'spam' : 'pending',
				fields: submissionFields,
			})
		} catch (err) {
			console.error('[advanced-forms] Failed to write submission:', err)
		}
	}

	// Optional forward to an editor-configured endpoint (never for spam).
	if (formConfig?.endpoint && !isSpam) {
		try {
			await fetch(formConfig.endpoint, {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify(fieldData),
			})
		} catch (err) {
			console.error('[advanced-forms] Forward failed:', err)
		}
	}

	// Mailgun notifications (never for spam).
	const mailgun = settings?.mailgun
	if (!isSpam && config.mailgunApiKey && mailgun?.enabled) {
		const {domain, fromEmail, fromName, tag} = mailgun
		if (domain && fromEmail) {
			const emails = buildNotifications(formConfig, fieldData, {
				defaultTo: mailgun.defaultToEmail?.trim(),
				formTitle: formConfig?.title || _formTitle || 'Form',
			})
			for (const email of emails) {
				try {
					await sendMailgun({
						apiKey: config.mailgunApiKey,
						// Unset means US — the advanced setting only exists for
						// EU-hosted Mailgun accounts.
						region: mailgun.region === 'eu' ? 'eu' : 'us',
						domain,
						from: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
						tag,
						...email,
					})
				} catch (err) {
					console.error('[advanced-forms] Mailgun send failed:', err)
				}
			}
		}
	}

	return {status: 200, data: {ok: true}}
}

/* ---------------------------------------------------------------------------
 * Validation — the form document's rules, applied to what actually arrived.
 * ------------------------------------------------------------------------ */

function validate(
	fields: FieldDef[],
	data: Record<string, string>,
): Record<string, string> | null {
	const errors: Record<string, string> = {}
	for (const field of fields) {
		if (field.fieldType === 'html') continue
		// A field the visitor never saw is never validated — conditions are
		// evaluated against the same submitted values the browser had.
		if (!isFieldVisible(field, data)) continue

		const name = fieldName(field)
		const value = (data[name] ?? '').trim()
		const fail = (message: string) => {
			errors[name] = field.validationMessage || message
		}

		if (field.required && !value) {
			errors[name] = 'This field is required.'
			continue
		}
		if (!value) continue

		switch (field.fieldType) {
			case 'email':
				if (!EMAIL_RX.test(value)) fail('Please enter a valid email address.')
				break
			case 'tel': {
				const fmt = field.phoneFormat ?? 'us'
				let pattern = PHONE[fmt] ?? PHONE.us
				if (fmt === 'custom' && field.customPattern) {
					try {
						pattern = new RegExp(field.customPattern)
					} catch {
						pattern = PHONE.us
					}
				}
				if (!pattern.test(value)) fail('Please enter a valid phone number.')
				break
			}
			case 'url':
				try {
					new URL(value)
				} catch {
					fail('Please enter a valid URL.')
				}
				break
			case 'number': {
				const n = Number(value)
				if (isNaN(n)) {
					fail('Please enter a valid number.')
					break
				}
				if (field.min != null && field.min !== '' && n < Number(field.min))
					fail(`Please enter ${field.min} or more.`)
				if (field.max != null && field.max !== '' && n > Number(field.max))
					fail(`Please enter ${field.max} or less.`)
				break
			}
			case 'date': {
				const t = Date.parse(value)
				if (isNaN(t)) {
					fail('Please enter a valid date.')
					break
				}
				if (field.min && !isNaN(Date.parse(field.min)) && t < Date.parse(field.min))
					fail(`Please pick ${field.min} or later.`)
				if (field.max && !isNaN(Date.parse(field.max)) && t > Date.parse(field.max))
					fail(`Please pick ${field.max} or earlier.`)
				break
			}
			case 'select':
			case 'radio':
				if (field.options?.length && !field.options.includes(value))
					fail('Please pick one of the listed options.')
				break
			case 'checkboxes': {
				// Multi-choice arrives comma-joined; every part must be a listed option.
				if (field.options?.length) {
					const parts = value.split(', ').filter(Boolean)
					if (parts.some((p) => !field.options!.includes(p)))
						fail('Please pick from the listed options.')
				}
				break
			}
			default:
				break
		}
		if (errors[name]) continue

		// Length and pattern rules apply to whatever free text survived above.
		if (['text', 'textarea'].includes(field.fieldType)) {
			if (field.minLength && value.length < field.minLength)
				fail(`Please use at least ${field.minLength} characters.`)
			else if (field.maxLength && value.length > field.maxLength)
				fail(`Please keep this under ${field.maxLength} characters.`)
		}
		if (!errors[name] && field.fieldType === 'text' && field.pattern) {
			try {
				if (!new RegExp(field.pattern).test(value))
					fail('Please match the requested format.')
			} catch {
				// An uncompilable editor regex never blocks a visitor.
			}
		}
	}
	return Object.keys(errors).length > 0 ? errors : null
}

/* ---------------------------------------------------------------------------
 * Notifications — merge tags resolved against the submission.
 * ------------------------------------------------------------------------ */

interface ResolvedEmail {
	to: string
	replyTo?: string
	subject: string
	text: string
	html: string
}

/**
 * Expands {field:name}, {form:title} and {all_fields} against a submission.
 * `allFields` is injected per output flavour — lines for text, a table for
 * html — so one template serves both parts of the message.
 */
function resolveTags(
	template: string,
	ctx: {formTitle: string; data: Record<string, string>; allFields: string},
): string {
	return template
		.replace(/\{all_fields\}/g, ctx.allFields)
		.replace(/\{form:title\}/g, ctx.formTitle)
		.replace(/\{field:([a-z0-9-_]+)\}/gi, (_, name) => ctx.data[name] ?? '')
}

/**
 * The emails one submission produces. Configured notifications each become
 * one message; a form with none falls back to the standard alert to the
 * default recipient — the behaviour forms had before notifications existed.
 */
function buildNotifications(
	form: FormConfig | null,
	data: Record<string, string>,
	opts: {defaultTo?: string; formTitle: string},
): ResolvedEmail[] {
	const fields = form?.fields ?? []
	const byName = new Map(fields.map((f) => [fieldName(f), f]))
	const labelFor = (key: string) => byName.get(key)?.label ?? humanize(key)
	const entries = Object.entries(data).filter(([k]) => !k.startsWith('_'))

	const allFieldsText = entries.map(([k, v]) => `${labelFor(k)}: ${v}`).join('\n')
	const allFieldsRows = entries
		.map(
			([k, v]) =>
				`<tr><td style="padding:8px 12px;border-bottom:1px solid #eee;font-weight:600;">${escapeHtml(labelFor(k))}</td><td style="padding:8px 12px;border-bottom:1px solid #eee;white-space:pre-wrap;">${escapeHtml(String(v ?? ''))}</td></tr>`,
		)
		.join('')
	const allFieldsTable = `<table style="width:100%;border-collapse:collapse;background:#fafafa;border:1px solid #eee;">${allFieldsRows}</table>`

	// Reply-To fallback: the first answer that looks like an email.
	const submitter = entries
		.map(([, v]) => String(v ?? '').trim())
		.find((v) => EMAIL_RX.test(v))

	const textCtx = {formTitle: opts.formTitle, data, allFields: allFieldsText}
	const defaultSubject = `New ${opts.formTitle} submission`
	const defaultHtml = `<div style="font-family:sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#333;"><h2 style="font-size:20px;color:#111;">New submission: ${escapeHtml(opts.formTitle)}</h2>${allFieldsTable}</div>`

	const configured = (form?.notifications ?? []).filter(
		(n) => n.enabled !== false,
	)

	if (configured.length === 0) {
		if (!opts.defaultTo) return []
		return [
			{
				to: opts.defaultTo,
				replyTo: submitter,
				subject: defaultSubject,
				text: allFieldsText,
				html: defaultHtml,
			},
		]
	}

	const emails: ResolvedEmail[] = []
	for (const notification of configured) {
		const to = resolveTags(notification.to ?? '', textCtx).trim() || opts.defaultTo
		// A merge tag that resolved to a non-address (empty field, free text)
		// silently drops the message rather than erroring the whole batch.
		if (!to || !EMAIL_RX.test(to)) continue

		const replyTo =
			resolveTags(notification.replyTo ?? '', textCtx).trim() || submitter
		const subject =
			resolveTags(notification.subject ?? '', textCtx).trim() || defaultSubject

		if (notification.body?.trim()) {
			const text = resolveTags(notification.body, textCtx)
			// The html flavour re-resolves with the table standing in for
			// {all_fields}; everything the editor wrote is escaped first, so a
			// merge tag is the only way markup enters the message.
			const htmlBody = resolveTags(escapeHtml(notification.body), {
				formTitle: escapeHtml(opts.formTitle),
				data: Object.fromEntries(
					Object.entries(data).map(([k, v]) => [k, escapeHtml(v)]),
				),
				allFields: allFieldsTable,
			}).replace(/\n/g, '<br/>')
			emails.push({
				to,
				replyTo: replyTo || undefined,
				subject,
				text,
				html: `<div style="font-family:sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#333;">${htmlBody}</div>`,
			})
		} else {
			emails.push({
				to,
				replyTo: replyTo || undefined,
				subject,
				text: allFieldsText,
				html: defaultHtml,
			})
		}
	}
	return emails
}

/* ---------------------------------------------------------------------------
 * Mailgun
 * ------------------------------------------------------------------------ */

interface MailgunOpts extends ResolvedEmail {
	apiKey: string
	region: 'us' | 'eu'
	domain: string
	from: string
	tag?: string
}

async function sendMailgun(o: MailgunOpts): Promise<void> {
	const host = o.region === 'eu' ? 'api.eu.mailgun.net' : 'api.mailgun.net'
	const url = `https://${host}/v3/${encodeURIComponent(o.domain)}/messages`

	const params = new URLSearchParams()
	params.set('from', o.from)
	params.set('to', o.to)
	params.set('subject', o.subject)
	params.set('text', o.text)
	params.set('html', o.html)
	if (o.replyTo) params.set('h:Reply-To', o.replyTo)
	if (o.tag) params.set('o:tag', o.tag)

	const res = await fetch(url, {
		method: 'POST',
		headers: {
			Authorization: `Basic ${btoa(`api:${o.apiKey}`)}`,
			'Content-Type': 'application/x-www-form-urlencoded',
		},
		body: params.toString(),
	})
	if (!res.ok)
		throw new Error(
			`Mailgun ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`,
		)
}
