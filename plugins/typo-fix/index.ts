// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { getErrorStack } from '@valenced/utils/error'
import type { MessageActions } from '../shared/modules'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi
const CORRECTION = /^(?:\*([^*\s][^*\n]*)|([^*\s][^*\n]*[^*\s])\*)$/
const SKIP = /```[\s\S]*?```|`[^`\n]*`|https?:\/\/\S+|<[^>\s]+>/g
const WORD = /[A-Za-z0-9À-ɏͰ-ӿ]+(?:['’][A-Za-z0-9À-ɏ]+)*/g
const WINDOW = 10 * 60 * 1000
const DISCORD_EPOCH = 1420070400000

// Functions
function distance(a: string, b: string) {
	const rows = [Array.from({ length: b.length + 1 }, (_, index) => index)]
	for (let i = 1; i <= a.length; i++) {
		const row = [i]
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1
			let best = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + cost)
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
				best = Math.min(best, rows[i - 2]![j - 2]! + 1)
			row.push(best)
		}
		rows.push(row)
	}
	return rows[a.length]![b.length]!
}

function parseCorrection(content: string) {
	const match = CORRECTION.exec(content.trim())
	const text = (match?.[1] ?? match?.[2])?.replace(/[.!?,]+$/, '')
	if (!text || text.length > 40 || text.split(/\s+/).length > 3) return
	return text
}

function applyCorrection(previous: string, correction: string) {
	const masked = previous.replace(SKIP, found => ' '.repeat(found.length))
	const words: Array<{ start: number; end: number }> = []
	WORD.lastIndex = 0
	for (let found = WORD.exec(masked); found; found = WORD.exec(masked))
		words.push({ start: found.index, end: found.index + found[0].length })

	const size = correction.split(/\s+/).length
	const limit = Math.max(1, Math.round(correction.length * 0.4))
	let best: { start: number; end: number; score: number } | undefined

	for (let index = 0; index + size <= words.length; index++) {
		const start = words[index]!.start
		const end = words[index + size - 1]!.end
		const phrase = previous.slice(start, end)
		if (phrase === correction) continue
		const score = distance(phrase.toLowerCase(), correction.toLowerCase())
		if (score <= limit && (!best || score <= best.score)) best = { start, end, score }
	}

	if (!best) return
	const old = previous.slice(best.start, best.end)
	const capital = old[0] !== old[0]!.toLowerCase()
	const next = capital ? correction[0]!.toUpperCase() + correction.slice(1) : correction
	if (next === old) return
	return previous.slice(0, best.start) + next + previous.slice(best.end)
}

function lastOwnMessage(channelId: string) {
	const me = lib.stores.UserStore().getCurrentUser()?.id
	if (!me) return
	const messages = lib.stores.MessageStore().getMessages(channelId)?.toArray() ?? []
	for (let index = messages.length - 1; index >= 0; index--) {
		const message = messages[index]!
		if (message.author.id !== me) continue
		const sent = Math.floor(Number(message.id) / 4194304) + DISCORD_EPOCH
		if (Date.now() - sent > WINDOW || message.state === 'SEND_FAILED') return
		return message.content ? message : undefined
	}
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		let unpatch: (() => void) | undefined

		cleanup(
			getModules(withProps<MessageActions>('sendMessage', 'receiveMessage'), actions => {
				unpatch = lib.patch.safeInstead(actions, 'sendMessage', function (args, original) {
					let sent = false
					const send = () => {
						sent = true
						return Reflect.apply(original, this, args)
					}

					try {
						const [channelId, message, , options] = args as unknown as [
							string,
							{ content?: string },
							unknown,
							{ messageReference?: unknown; attachmentsToUpload?: unknown[]; stickerIds?: unknown[] } | undefined,
						]
						if (options?.messageReference || options?.attachmentsToUpload?.length || options?.stickerIds?.length)
							return send()

						const correction = parseCorrection(message?.content ?? '')
						if (!correction) return send()
						const previous = lastOwnMessage(channelId)
						const fixed = previous && applyCorrection(previous.content, correction)
						if (!previous || !fixed) return send()

						actions.editMessage(channelId, previous.id, { content: fixed })
						lib.ui.toast('Fixed your last message')
						return Promise.resolve()
					} catch (e) {
						plugin.reportError(`Typo Fix failed: ${getErrorStack(e)}`)
						if (sent) throw e
						return send()
					}
				})
			}),
			() => unpatch?.(),
		)
	},
})
