// Imports
import { Linking } from 'react-native'
import { registerCommands } from '../../shared/commands'
import { rest } from '../../shared/modules'
import { alert, choose, copy, toast } from '../../shared/ui'
import type { Channel } from '../../shared/stores'

// Types
interface Link {
	url: string
	name: string
}

// Variables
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
	const { body } = await rest<any[]>('get', {
		url: `/channels/${channel.id}/messages`,
		query: { limit: 100 },
	})
	const links = linksIn(body ?? [])
	if (!links.length) {
		toast('No links in the last 100 messages')
		return
	}

	choose(
		'ported-link-drawer',
		'Recent links',
		links.map(link => ({
			label: `${short(link.url)} · ${link.name}`,
			onPress: () =>
				alert('ported-link-open', 'Open this link?', link.url, [
					{ text: 'Open', variant: 'primary', onPress: () => Linking.openURL(link.url) },
					{ text: 'Copy', onPress: () => copy(link.url, 'Copied link') },
					{ text: 'Close' },
				]),
		})),
	)
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		const onError = (error: string) => plugin.reportError(error)

		cleanup(
			registerCommands(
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
