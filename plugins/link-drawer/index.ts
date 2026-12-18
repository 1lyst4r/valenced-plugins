// Imports
import { Linking } from 'react-native'
import type { Channel } from '../shared/stores'
import type { SharedApi } from '../shared'

// Types
interface Link {
	url: string
	name: string
}

// Variables
let lib: SharedApi
const URLS = /https?:\/\/[^\s<>|"`]+/g
const MAX = 40

// Functions
const count = (text: string, char: string) => text.split(char).length - 1

const trim = (url: string, underscored: boolean) => {
	const punctuation = underscored ? /[.,;:!?'*_~\]]$/ : /[.,;:!?'*~\]]$/
	let result = url
	while (punctuation.test(result) || (result.endsWith(')') && count(result, ')') > count(result, '(')))
		result = result.slice(0, -1)
	return result
}

function linksIn(messages: any[]) {
	const links = new Map<string, Link>()
	for (const message of messages)
		for (const found of String(message.content ?? '').matchAll(URLS)) {
			const url = trim(found[0], found.input[found.index - 1] === '_')
			if (!links.has(url))
				links.set(url, {
					url,
					name: message.author?.global_name ?? message.author?.username ?? 'Unknown',
				})
		}
	return [...links.values()].slice(0, MAX)
}

const short = (url: string) => {
	const text = url.replace(/^https?:\/\/(www\.)?/, '')
	return text.length > 48 ? `${text.slice(0, 47)}…` : text
}

async function show(channel: Channel) {
	const { body } = await lib.modules.rest<any[]>('get', {
		url: `/channels/${channel.id}/messages`,
		query: { limit: 100 },
	})
	const links = linksIn(body ?? [])
	if (!links.length) {
		lib.ui.toast('No links in the last 100 messages')
		return
	}

	lib.ui.choose(
		'link-drawer',
		'Recent links',
		links.map(link => ({
			label: `${short(link.url)} · ${link.name}`,
			onPress: () =>
				lib.ui.alert('link-open', 'Open this link?', link.url, [
					{ text: 'Open', variant: 'primary', onPress: () => Linking.openURL(link.url) },
					{ text: 'Copy', onPress: () => lib.ui.copy(link.url, 'Copied link') },
					{ text: 'Close' },
				]),
		})),
	)
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		const onError = (error: string) => plugin.reportError(error)

		cleanup(
			lib.commands.registerCommands(
				[
					{
						name: 'links',
						description: 'Show recent links in this channel, only to you',
						run: (_, channel) => show(channel),
					},
				],
				onError,
			),
		)
	},
})
