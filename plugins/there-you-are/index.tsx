// Imports
import { processColor } from 'react-native'
import { addProfileMenuItem } from '../../shared/profilemenu'
import { onMessageRow, rerender } from '../../shared/rows'
import { read, settingsPage, write } from '../../shared/settings'
import {
	ChannelStore,
	DM,
	MessageStore,
	RelationshipStore,
	SelectedChannelStore,
	UserStore,
} from '../../shared/stores'
import { toast } from '../../shared/ui'

// Types
interface Settings {
	friends: boolean
	color: string
	added: string[]
	removed: string[]
}

// Variables
const defaults: Settings = { friends: true, color: '#23a55a', added: [], removed: [] }
const RECENT = 40

// Functions
const chosen = (userId: string, settings: Settings) =>
	settings.added.includes(userId) ||
	(settings.friends && !!RelationshipStore().isFriend(userId) && !settings.removed.includes(userId))

function redraw(userId: string) {
	const channelId = SelectedChannelStore().getChannelId()
	if (!channelId) return
	const messages = MessageStore().getMessages(channelId)?.toArray() ?? []
	for (const message of messages.filter(entry => entry.author?.id === userId).slice(-RECENT))
		rerender(channelId, message.id)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		const toggle = (userId: string) => {
			const settings = read(jsonStorage, defaults)
			const on = chosen(userId, settings)
			const added = settings.added.filter(id => id !== userId)
			const removed = settings.removed.filter(id => id !== userId)
			const friend = settings.friends && !!RelationshipStore().isFriend(userId)

			if (on && friend) removed.push(userId)
			else if (!on && !friend) added.push(userId)
			write(jsonStorage, defaults, { added, removed })
			toast(on ? 'No longer highlighted' : 'Their messages are highlighted')
			setTimeout(() => redraw(userId), 100)
		}

		cleanup(
			onMessageRow(
				(message, record, row) => {
					const userId = record.author?.id
					if (!userId || record.webhookId || userId === UserStore().getCurrentUser()?.id) return message
					const channel = ChannelStore().getChannel(record.channel_id)
					if (!channel || channel.type === DM) return message

					const settings = read(jsonStorage, defaults)
					const existing = row.backgroundHighlight
					if (existing?.backgroundColor != null || existing?.gutterColor != null) return message
					if (!chosen(userId, settings)) return message

					row.backgroundHighlight = {
						backgroundColor: processColor(`${settings.color}22`) as number,
						gutterColor: processColor(settings.color) as number,
					}
					return message
				},
				error => plugin.reportError(error),
			),
			addProfileMenuItem('there-you-are', userId =>
				userId === UserStore().getCurrentUser()?.id
					? null
					: {
							label: chosen(userId, read(jsonStorage, defaults))
								? 'Stop Highlighting'
								: 'Highlight Their Messages',
							action: () => toggle(userId),
						},
			),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{
			type: 'switch',
			key: 'friends',
			label: 'Highlight all friends',
			subLabel: 'Add or remove anyone from their profile ⋯ menu.',
		},
		{
			type: 'choice',
			key: 'color',
			label: 'Color',
			options: [
				{ label: 'Green', value: '#23a55a' },
				{ label: 'Blue', value: '#5865f2' },
				{ label: 'Pink', value: '#eb459e' },
				{ label: 'Yellow', value: '#f0b232' },
			],
		},
	]),
})
