// Imports
import { processColor } from 'react-native'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	friends: boolean
	color: string
	added: string[]
	removed: string[]
}

// Variables
let lib: SharedApi
const defaults: Settings = { friends: true, color: '#23a55a', added: [], removed: [] }
const RECENT = 40

// Functions
const chosen = (userId: string, settings: Settings) =>
	settings.added.includes(userId) ||
	(settings.friends && !!lib.stores.RelationshipStore().isFriend(userId) && !settings.removed.includes(userId))

function redraw(userId: string) {
	const channelId = lib.stores.SelectedChannelStore().getChannelId()
	if (!channelId) return
	const messages = lib.stores.MessageStore().getMessages(channelId)?.toArray() ?? []
	for (const message of messages.filter(entry => entry.author?.id === userId).slice(-RECENT))
		lib.rows.rerender(channelId, message.id)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		const toggle = (userId: string) => {
			const settings = lib.settings.read(jsonStorage, defaults)
			const on = chosen(userId, settings)
			const added = settings.added.filter(id => id !== userId)
			const removed = settings.removed.filter(id => id !== userId)
			const friend = settings.friends && !!lib.stores.RelationshipStore().isFriend(userId)

			if (on && friend) removed.push(userId)
			else if (!on && !friend) added.push(userId)
			lib.settings.write(jsonStorage, defaults, { added, removed })
			lib.ui.toast(on ? 'No longer highlighted' : 'Their messages are highlighted')
			setTimeout(() => redraw(userId), 100)
		}

		cleanup(
			lib.rows.onMessageRow(
				(message, record, row) => {
					const userId = record.author?.id
					if (!userId || record.webhookId || userId === lib.stores.UserStore().getCurrentUser()?.id) return message
					const channel = lib.stores.ChannelStore().getChannel(record.channel_id)
					if (!channel || channel.type === lib.stores.DM) return message

					const settings = lib.settings.read(jsonStorage, defaults)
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
			lib.profilemenu.addProfileMenuItem('there-you-are', userId =>
				userId === lib.stores.UserStore().getCurrentUser()?.id
					? null
					: {
							label: chosen(userId, lib.settings.read(jsonStorage, defaults))
								? 'Stop Highlighting'
								: 'Highlight Their Messages',
							action: () => toggle(userId),
						},
			),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(defaults, [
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
	])(props),
})
