// Imports
import type { Channel } from '../shared/stores'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi
const DEPTH = 15
const SIZE = 30
const FORWARD = 1

// Functions
function parentOf(message: any) {
	const reference = message?.messageReference ?? message?.message_reference
	if (!reference?.message_id || reference.type === FORWARD) return
	return {
		channelId: String(reference.channel_id ?? message.channel_id),
		id: String(reference.message_id),
	}
}

const loaded = (channelId: string): any[] =>
	lib.stores.MessageStore().getMessages(channelId)?.toArray() ?? []

const order = (a: { id: string }, b: { id: string }) =>
	a.id.length - b.id.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

async function find(channelId: string, id: string): Promise<any> {
	const cached = lib.stores.MessageStore().getMessage(channelId, id)
	if (cached) return cached
	try {
		const { body } = await lib.modules.rest<any[]>('get', {
			url: `/channels/${channelId}/messages`,
			query: { around: id, limit: 1 },
		})
		return body?.find(message => message.id === id)
	} catch {
		return
	}
}

function line(message: any, selected: string) {
	const author = message.author
	const name =
		author?.globalName ?? author?.global_name ?? author?.username ?? 'Unknown'
	const text =
		message.content || (message.attachments?.length ? '(attachment)' : '(no text)')
	return `${message.id === selected ? '▶ ' : ''}${name}: ${text}`
}

async function collect(start: any, channelId: string) {
	const chain: any[] = [start]
	const known = new Set<string>([start.id])
	let missing = false

	for (let current = start, depth = 0; depth < DEPTH; depth++) {
		const parent = parentOf(current)
		if (!parent || known.has(parent.id)) break
		current = await find(parent.channelId, parent.id)
		if (!current) {
			missing = true
			break
		}
		chain.unshift(current)
		known.add(current.id)
	}

	for (const message of [...loaded(channelId)].sort(order)) {
		if (chain.length >= SIZE) break
		const parent = parentOf(message)
		if (parent && known.has(parent.id) && !known.has(message.id)) {
			chain.push(message)
			known.add(message.id)
		}
	}

	chain.sort(order)
	return { chain, missing }
}

async function show(message: any, channel: Channel) {
	const { chain, missing } = await collect(message, channel.id)
	const lines = chain.map(entry => line(entry, message.id))
	if (missing) lines.unshift('(an earlier message was deleted or could not be loaded)')

	lib.ui.alert('reply-chain', 'Reply chain', lines.join('\n\n'), [
		{
			text: 'Jump to start',
			variant: 'primary',
			onPress: () => lib.modules.openChannel(channel.id, channel.guild_id, chain[0].id),
		},
		{ text: 'Close' },
	])
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		cleanup(
			lib.sheet.addMessageActions(
				({ message, channel }) => {
					const related =
						parentOf(message) ||
						loaded(channel.id).some(other => parentOf(other)?.id === message.id)

					return related
						? [
								{
									label: 'Show Reply Chain',
									icon: 'ArrowAngleLeftUpIcon',
									onPress: () => show(message, channel),
								},
							]
						: []
				},
				error => plugin.reportError(error),
			),
		)
	},
})
