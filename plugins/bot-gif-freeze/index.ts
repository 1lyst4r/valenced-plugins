// Imports
import { Dispatcher } from '@valenced/discord/common/flux'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import type { SharedApi } from '../shared'

// Types
interface ApiMessage {
	id: string
	channel_id: string
	author?: { bot?: boolean }
	webhook_id?: string
	attachments?: any[]
	embeds?: any[]
}

interface Original {
	channelId: string
	attachments?: any[]
	embeds?: any[]
}

// Variables
let lib: SharedApi
const KEEP = 300
const GIF = /\.gif(?:$|\?)/i
const PROXY = /^https:\/\/(?:media\.discordapp\.net|images-ext-\d+\.discordapp\.net)\//

// Functions
function remember(set: Set<string>, id: string) {
	set.add(id)
	if (set.size > KEEP * 4) set.delete(set.values().next().value!)
}

const frozenUrl = (url: string) => url.endsWith('format=png')

const still = (url: string) =>
	`${url}${url.endsWith('?') || url.endsWith('&') ? '' : url.includes('?') ? '&' : '?'}format=png`

function freezeImage(image: any) {
	if (!image?.proxy_url || !PROXY.test(image.proxy_url) || frozenUrl(image.proxy_url)) return image
	if (!GIF.test(image.url ?? '') && !GIF.test(image.proxy_url)) return image
	const url = still(image.proxy_url)
	return { ...image, url, proxy_url: url }
}

function freezeAttachment(attachment: any) {
	const gif = attachment.content_type === 'image/gif' || GIF.test(attachment.filename ?? '')
	if (!gif || !attachment.proxy_url || !PROXY.test(attachment.proxy_url) || frozenUrl(attachment.proxy_url))
		return attachment
	return { ...attachment, content_type: 'image/png', proxy_url: still(attachment.proxy_url) }
}

function freezeEmbed(embed: any) {
	if (embed.type === 'gifv' && embed.thumbnail?.proxy_url && PROXY.test(embed.thumbnail.proxy_url)) {
		if (frozenUrl(embed.thumbnail.proxy_url)) return embed
		const url = still(embed.thumbnail.proxy_url)
		const image = { ...embed, type: 'image', thumbnail: { ...embed.thumbnail, url, proxy_url: url } }
		delete image.video
		return image
	}

	const image = freezeImage(embed.image)
	const thumbnail = freezeImage(embed.thumbnail)
	if (image === embed.image && thumbnail === embed.thumbnail) return embed
	return { ...embed, ...(image && { image }), ...(thumbnail && { thumbnail }) }
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		const frozen = new Map<string, Original>()
		const playing = new Set<string>()
		const bots = new Set<string>()

		function freeze(message?: ApiMessage) {
			if (!message?.id || playing.has(message.id)) return
			if (message.author?.bot || message.webhook_id) remember(bots, message.id)
			if (!bots.has(message.id)) return

			const original: Original = { ...frozen.get(message.id), channelId: message.channel_id }
			let changed = false

			for (const [key, change] of [
				['attachments', freezeAttachment],
				['embeds', freezeEmbed],
			] as const) {
				const items = message[key]
				if (!items?.length) continue
				const next = items.map(change)
				if (next.every((item, index) => item === items[index])) continue
				original[key] = items
				message[key] = next
				changed = true
			}

			if (!changed) return
			frozen.set(message.id, original)
			if (frozen.size > KEEP) frozen.delete(frozen.keys().next().value!)
		}

		function play(id: string) {
			const original = frozen.get(id)
			if (!original) return
			remember(playing, id)
			frozen.delete(id)
			const message: Record<string, unknown> = { id, channel_id: original.channelId }
			if (original.attachments) message.attachments = original.attachments
			if (original.embeds) message.embeds = original.embeds
			Dispatcher.dispatch({ type: 'MESSAGE_UPDATE', message } as never)
		}

		const one = <T extends { message?: ApiMessage }>(payload: T) => {
			freeze(payload.message)
			return payload
		}

		cleanup(
			onFluxEventDispatched<{ message?: ApiMessage }>('MESSAGE_CREATE', one),
			onFluxEventDispatched<{ message?: ApiMessage }>('MESSAGE_UPDATE', one),
			onFluxEventDispatched<{ messages?: ApiMessage[] }>('LOAD_MESSAGES_SUCCESS', payload => {
				for (const message of payload.messages ?? []) freeze(message)
				return payload
			}),
			lib.sheet.addMessageActions(
				({ message }) =>
					frozen.has(message.id)
						? [{ label: 'Play GIF', icon: 'PlayIcon', onPress: () => play(message.id) }]
						: [],
				error => plugin.reportError(error),
			),
		)
	},
})
