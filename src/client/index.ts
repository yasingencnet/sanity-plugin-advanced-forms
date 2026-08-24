/**
 * The browser half of a rendered form.
 *
 * The plugin deliberately ships no markup and no styling — a form belongs in
 * its host's own design language — but the *behaviour* between the visitor's
 * click and the server's answer is not design: the payload shape, the
 * conditional show/hide rules, the spam timestamp and the pending state all
 * have to agree with `../server` exactly, and a renderer that reimplements
 * them drifts. So the host writes the HTML and the CSS, and this drives it.
 *
 * What it expects of that HTML is the contract documented in the README: a
 * `data-advanced-form` element carrying the reserved inputs, one
 * `[data-field]` wrapper per field, and — for the pending state — a submit
 * button plus optional `[data-form-status]` live region. Everything the
 * runtime looks for by class name is configurable, so it imposes no naming.
 */
import {isFieldVisible, type FieldConditions} from '../shared'

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Class names the runtime looks for, or creates. */
export interface AdvancedFormClassNames {
	/** The error line added under a field. Created by the runtime. */
	error?: string
	/** The submit button, which carries the pending state. */
	submit?: string
	/** A field wrapper, used to find a textarea's character counter. */
	field?: string
}

/** Everything the runtime says to a visitor, for translation or tone. */
export interface AdvancedFormMessages {
	required?: string
	email?: string
	/** The server answered, but not with success. */
	failed?: string
	/** The request never arrived. */
	network?: string
	/** Announced to assistive tech while the request is in flight. */
	pending?: string
}

export interface AdvancedFormOptions {
	/** Where the payload is POSTed. Defaults to `/api/form`. */
	endpoint?: string
	classNames?: AdvancedFormClassNames
	messages?: AdvancedFormMessages
}

const DEFAULT_CLASSES: Required<AdvancedFormClassNames> = {
	error: 'form-block__error',
	submit: 'form-block__submit',
	field: 'form-block__field',
}

const DEFAULT_MESSAGES: Required<AdvancedFormMessages> = {
	required: 'This field is required.',
	email: 'Please enter a valid email address.',
	failed: 'Something went wrong. Please try again later.',
	network: 'Network error. Please try again.',
	pending: 'Sending…',
}

export function initAdvancedForms(options: AdvancedFormOptions = {}): void {
	const endpoint = options.endpoint ?? '/api/form'
	const cls = {...DEFAULT_CLASSES, ...options.classNames}
	const msg = {...DEFAULT_MESSAGES, ...options.messages}

	/** One error line under a field; cleared on the next attempt or input. */
	const setFieldError = (
		form: HTMLFormElement,
		name: string,
		message: string | null,
	): void => {
		const wrap = form.querySelector<HTMLElement>(`[data-field="${name}"]`)
		if (!wrap) return
		let error = wrap.querySelector<HTMLElement>(`.${cls.error}`)
		if (!message) {
			error?.remove()
			return
		}
		if (!error) {
			error = document.createElement('p')
			error.className = cls.error
			wrap.append(error)
		}
		error.textContent = message
	}

	const clearErrors = (form: HTMLFormElement): void => {
		form.querySelectorAll(`.${cls.error}`).forEach((el) => el.remove())
		const formError = form.querySelector<HTMLElement>('[data-form-error]')
		if (formError) formError.hidden = true
	}

	/**
	 * The payload the server handler expects: one string per field (checkbox
	 * groups join with ", "), plus the underscore-prefixed reserved keys.
	 */
	const collect = (form: HTMLFormElement): Record<string, string> => {
		const data = new FormData(form)
		const payload: Record<string, string> = {
			_formId: form.dataset.formId ?? '',
			_formTitle: form.dataset.formTitle ?? '',
		}
		for (const key of new Set(data.keys())) {
			const values = data
				.getAll(key)
				.map((value) => String(value))
				.filter((value, index, all) => value !== '' || all.length === 1)
			payload[key] = values.join(', ')
		}
		return payload
	}

	/**
	 * The live half of conditional logic: re-evaluate every conditional field
	 * against the current values, hide the ones whose rules say so, and disable
	 * their inputs — a disabled input stays out of FormData, so a hidden answer
	 * is never submitted. The server runs the same rules (../shared) before
	 * validating, so hiding here is presentation, not trust.
	 */
	const applyConditions = (form: HTMLFormElement): void => {
		const wraps = form.querySelectorAll<HTMLElement>('[data-conditions]')
		if (wraps.length === 0) return

		const data: Record<string, string> = {}
		const current = new FormData(form)
		for (const key of new Set(current.keys())) {
			data[key] = current
				.getAll(key)
				.map((v) => String(v))
				.filter(Boolean)
				.join(', ')
		}

		for (const wrap of wraps) {
			let conditions: FieldConditions
			try {
				conditions = JSON.parse(wrap.dataset.conditions ?? '')
			} catch {
				continue
			}
			const visible = isFieldVisible({_key: wrap.dataset.field ?? '', conditions}, data)
			wrap.hidden = !visible
			wrap.querySelectorAll<HTMLInputElement>('input, textarea, select').forEach((el) => {
				el.disabled = !visible
			})
		}
	}

	/** The obvious cases, to save a round trip. The server is the truth. */
	const validate = (form: HTMLFormElement): boolean => {
		let ok = true
		const seen = new Set<string>()
		for (const el of form.querySelectorAll<HTMLInputElement>('[data-required]')) {
			if (el.disabled) continue
			const name = el.name
			if (seen.has(name)) continue
			seen.add(name)

			let value = ''
			if (el.type === 'radio' || el.type === 'checkbox') {
				const checked = form.querySelectorAll(`input[name="${name}"]:checked`).length
				value = checked > 0 ? 'x' : ''
			} else {
				value = el.value.trim()
			}

			if (!value) {
				setFieldError(form, name, msg.required)
				ok = false
				continue
			}
			if (el.dataset.fieldtype === 'email' && !EMAIL_RX.test(el.value.trim())) {
				setFieldError(form, name, msg.email)
				ok = false
			}
		}
		return ok
	}

	document.querySelectorAll<HTMLFormElement>('[data-advanced-form]').forEach((form) => {
		if (form.dataset.bound) return
		form.dataset.bound = 'true'

		// The render moment, for the server's too-fast-to-be-human check.
		const timestamp = form.querySelector<HTMLInputElement>('[data-form-timestamp]')
		if (timestamp) timestamp.value = String(Date.now())

		// Live 0/475-style counter on capped textareas.
		form.querySelectorAll<HTMLTextAreaElement>('textarea[maxlength]').forEach((area) => {
			const counter = area.closest(`.${cls.field}`)?.querySelector('[data-counter]')
			if (!counter) return
			area.addEventListener('input', () => {
				counter.textContent = `${area.value.length}/${area.maxLength}`
			})
		})

		// Errors clear as the visitor fixes the field; conditions re-run so
		// dependent fields appear the moment their rules are met.
		form.addEventListener('input', (event) => {
			const target = event.target as HTMLInputElement | null
			if (target?.name) setFieldError(form, target.name, null)
			applyConditions(form)
		})
		form.addEventListener('change', () => applyConditions(form))
		applyConditions(form)

		form.addEventListener('submit', async (event) => {
			event.preventDefault()
			clearErrors(form)
			if (!validate(form)) return

			const submit = form.querySelector<HTMLButtonElement>(`.${cls.submit}`)
			const formError = form.querySelector<HTMLElement>('[data-form-error]')
			const status = form.querySelector<HTMLElement>('[data-form-status]')
			const fail = (message: string) => {
				if (formError) {
					formError.textContent = message
					formError.hidden = false
				}
			}

			/**
			 * In flight, the button is out of service and says so three ways:
			 * disabled, so a second click cannot post the form twice;
			 * `data-pending`, for whatever busy state the host styles onto it;
			 * and `aria-busy` plus a live region for anyone who sees neither.
			 *
			 * Restored in a `finally`, so a rejected request leaves a form the
			 * visitor can correct and send again.
			 */
			const setPending = (pending: boolean) => {
				if (submit) {
					submit.disabled = pending
					submit.toggleAttribute('data-pending', pending)
					submit.setAttribute('aria-busy', String(pending))
				}
				if (status) status.textContent = pending ? msg.pending : ''
			}

			setPending(true)
			try {
				const res = await fetch(endpoint, {
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify(collect(form)),
				})
				const data = await res.json().catch(() => null)

				if (res.ok && data?.ok) {
					// The form's confirmation decides what success looks like:
					// navigate away, or swap in the message panel.
					const type = form.dataset.confirmType ?? 'message'
					const target = form.dataset.confirmTarget ?? ''
					if ((type === 'redirect' || type === 'page') && target) {
						window.location.assign(target)
						return
					}
					const success =
						form.parentElement?.querySelector<HTMLElement>('[data-form-success]')
					form.hidden = true
					if (success) success.hidden = false
					return
				}
				if (res.status === 422 && data?.errors) {
					for (const [name, message] of Object.entries(data.errors)) {
						setFieldError(form, name, String(message))
					}
					return
				}
				fail(msg.failed)
			} catch {
				fail(msg.network)
			} finally {
				setPending(false)
			}
		})
	})
}
