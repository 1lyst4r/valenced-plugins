// Imports
import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import { sendText } from '../../shared/modules'
import { read, write } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { ChannelStore, channelName, GuildStore, noPing } from '../../shared/stores'
import { choose, toast } from '../../shared/ui'
import type { Message } from '../../shared/stores'

// Types
interface Settings {
	recent: string[]
}

// Variables
const defaults: Settings = { recent: [] }
const LIMIT = 2000

// Functions
const bodyOf = (message: Message) =>
	[
		noPing(message.content ?? ''),
		...(message.attachments ?? []).map(attachment => attachment.url),
	]
		.filter(Boolean)
		.join('\n')

function privateChannels(): string[] {
	try {
		const store = (Stores as unknown as Record<string, any>).PrivateChannelSortStore
		return store?.getPrivateChannelIds?.() ?? []
	} catch {
		return []
	}
}

function labelFor(channelId: string) {
	const guildId = ChannelStore().getChannel(channelId)?.guild_id
	const guild = guildId ? GuildStore().getGuild(guildId)?.name : undefined
	return guild ? `${channelName(channelId)} · ${guild}` : channelName(channelId)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		cleanup(
			onFluxEventDispatched<{ channelId?: string }>('CHANNEL_SELECT', payload => {
				const id = payload.channelId
				if (jsonStorage.loaded && id && ChannelStore().getChannel(id)) {
					const { recent } = read(jsonStorage, defaults)
					write(jsonStorage, defaults, {
						recent: [id, ...recent.filter(other => other !== id)].slice(0, 12),
					})
				}
				return payload
			}),
			addMessageActions(
				({ message, channel }) => {
					const body = bodyOf(message)
					if (!body) return []

					return [
						{
							label: 'Clean Forward',
							icon: 'SendMessageIcon',
							onPress() {
								if (body.length > LIMIT) {
									toast('Too long to send as one message')
									return
								}

								const ids = [
									...new Set([
										channel.id,
										...read(jsonStorage, defaults).recent,
										...privateChannels(),
									]),
								]
									.filter(id => ChannelStore().getChannel(id))
									.slice(0, 30)

								choose(
									'ported-clean-forward',
									'Clean Forward to',
									ids.map(id => ({
										label: labelFor(id),
										onPress() {
											try {
												sendText(id, body, false)
												toast(`Sent to ${channelName(id)}`)
											} catch (e) {
												toast('Could not forward the message')
												plugin.reportError(String(e))
											}
										},
									})),
								)
							},
						},
					]
				},
				error => plugin.reportError(error),
			),
		)
	},
})
