// Imports
import { Dispatcher } from '@valenced/discord/common/flux'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	titles: boolean
	thumbnails: boolean
}

interface Entry {
	original: boolean
	votes: number
	locked: boolean
}

interface Branding {
	titles: Array<Entry & { title: string }>
	thumbnails: Array<Entry & { timestamp: number }>
}

interface ApiMessage {
	id: string
	channel_id: string
	embeds?: any[]
}

// Variables
let lib: SharedApi
const defaults: Settings = { titles: true, thumbnails: true }
const VIDEO = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/

// Functions
const trusted = <T extends Entry>(entry: T | undefined) =>
	entry && !entry.original && (entry.locked || entry.votes >= 0) ? entry : undefined

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		const cache = new Map<string, Promise<Branding | null>>()
		let stopped = false

		const lookup = (video: string) => {
			let result = cache.get(video)
			if (!result) {
				result = fetch(`https://sponsor.ajay.app/api/branding?videoID=${video}`)
					.then(response => {
						if (response.ok) return response.json() as Promise<Branding>
						if (response.status !== 404) cache.delete(video)
						return null
					})
					.catch(() => {
						cache.delete(video)
						return null
					})
				cache.set(video, result)
				if (cache.size > 500) cache.delete(cache.keys().next().value!)
			}
			return result
		}

		async function rebrand(message: ApiMessage) {
			const { titles, thumbnails } = lib.settings.read(jsonStorage, defaults)
			const embeds = (message.embeds ?? []).map(embed => ({ ...embed }))
			let changed = false

			for (const embed of embeds) {
				const video = VIDEO.exec(embed.url ?? '')?.[1]
				if (!video) continue
				const branding = await lookup(video)

				const title = trusted(branding?.titles?.[0])?.title
				if (titles && title) {
					embed.title = title.replace(/(^|\s)>(?=\S)/g, '$1')
					changed = true
				}

				const frame = trusted(branding?.thumbnails?.[0])
				if (thumbnails && frame && embed.thumbnail) {
					const url = `https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=${video}&time=${frame.timestamp}`
					embed.thumbnail = { ...embed.thumbnail, url, proxy_url: url }
					changed = true
				}
			}

			if (changed && !stopped)
				Dispatcher.dispatch({
					type: 'MESSAGE_UPDATE',
					deArrow: true,
					message: { id: message.id, channel_id: message.channel_id, embeds },
				} as never)
		}

		const queue = (message?: ApiMessage) => {
			if (!message?.embeds?.some(embed => VIDEO.test(embed.url ?? ''))) return
			setTimeout(() => {
				rebrand(message).catch(e => console.warn(String(e)))
			}, 300)
		}

		cleanup(
			() => {
				stopped = true
			},
			onFluxEventDispatched<{ message?: ApiMessage }>('MESSAGE_CREATE', payload => {
				queue(payload.message)
				return payload
			}),
			onFluxEventDispatched<{ message?: ApiMessage; deArrow?: boolean }>('MESSAGE_UPDATE', payload => {
				if (!payload.deArrow) queue(payload.message)
				return payload
			}),
			onFluxEventDispatched<{ messages?: ApiMessage[] }>('LOAD_MESSAGES_SUCCESS', payload => {
				for (const message of payload.messages ?? []) queue(message)
				return payload
			}),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(defaults, [
		{ type: 'switch', key: 'titles', label: 'Replace titles' },
		{ type: 'switch', key: 'thumbnails', label: 'Replace thumbnails' },
		{ type: 'note', text: 'The IDs of YouTube videos linked in channels and DMs you view are sent to the DeArrow servers.' },
	])(props),
})
