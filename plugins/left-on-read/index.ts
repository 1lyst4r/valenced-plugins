// Imports
import { Stores } from '@valenced/discord/flux'
import { Linking } from 'react-native'
import { registerCommands } from '../../shared/commands'
import { rest } from '../../shared/modules'
import { ChannelStore, displayName, DM, RelationshipStore, UserStore } from '../../shared/stores'
import { choose, toast } from '../../shared/ui'
import type { Message } from '../../shared/stores'

// Types
interface Waiting {
	channelId: string
	label: string
}

// Variables
const CHECKED = 15
const PAUSE = 250
const CALL = 3

// Functions
const recentDms = (): string[] =>
	((Stores as unknown as Record<string, any>).PrivateChannelSortStore?.getPrivateChannelIds?.() ?? [])
		.filter((id: string) => ChannelStore().getChannel(id)?.type === DM)
		.slice(0, CHECKED)

function age(timestamp: unknown) {
	const hours = Math.floor((Date.now() - Date.parse(String(timestamp))) / 3600000)
	if (!(hours >= 1)) return 'just now'
	return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`
}

async function findWaiting() {
	const me = UserStore().getCurrentUser().id
	const waiting: Waiting[] = []
	let failed = 0

	for (const [index, channelId] of recentDms().entries()) {
		if (index) await new Promise(resolve => setTimeout(resolve, PAUSE))
		try {
			const { body } = await rest<Message[]>('get', {
				url: `/channels/${channelId}/messages`,
				query: { limit: 1 },
			})
			const last = body?.[0]
			if (!last || last.type === CALL) continue
			if (last.author.id === me || last.author.bot || RelationshipStore().isBlocked(last.author.id)) continue

			const text = (last.content || 'Attachment').replace(/\s+/g, ' ').slice(0, 40)
			const user = UserStore().getUser(last.author.id) ?? last.author
			waiting.push({ channelId, label: `${displayName(user)} (${age(last.timestamp)}): ${text}` })
		} catch {
			failed++
			if (failed >= 3) break
		}
	}

	return { waiting, failed }
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		let busy = false

		cleanup(
			registerCommands(
				[
					{
						name: 'unanswered',
						description: 'List DMs you have not answered',
						async run() {
							if (busy) return
							busy = true
							try {
								toast('Checking your recent DMs')
								const { waiting, failed } = await findWaiting()
								if (!waiting.length) {
									toast(failed ? 'Could not check your DMs' : 'No unanswered DMs')
									return
								}
								choose(
									'ported-left-on-read',
									failed ? 'Unanswered (some DMs skipped)' : 'Unanswered DMs',
									waiting.map(({ channelId, label }) => ({
										label,
										onPress: () => {
											Linking.openURL(`https://discord.com/channels/@me/${channelId}`)
										},
									})),
								)
							} finally {
								busy = false
							}
						},
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
})
