// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { read, settingsPage } from '../../shared/settings'
import { UserStore } from '../../shared/stores'

// Types
interface Settings {
	noPingOnMyReplies: boolean
	pingMeOnReplies: boolean
}

// Variables
const defaults: Settings = { noPingOnMyReplies: true, pingMeOnReplies: false }

const REPLY_EVENTS = ['CREATE_PENDING_REPLY', 'CREATE_SHALLOW_PENDING_REPLY']

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		cleanup(
			...REPLY_EVENTS.map(type =>
				onFluxEventDispatched<{ shouldMention?: boolean }>(type, payload => {
					if (read(jsonStorage, defaults).noPingOnMyReplies)
						payload.shouldMention = false
					return payload
				}),
			),
			onFluxEventDispatched<{ message?: any }>('MESSAGE_CREATE', payload => {
				if (!read(jsonStorage, defaults).pingMeOnReplies) return payload
				const message = payload.message
				const me = UserStore().getCurrentUser()
				if (
					me &&
					message?.referenced_message?.author?.id === me.id &&
					message.author?.id !== me.id &&
					!message.mentions?.some((user: { id: string }) => user.id === me.id)
				)
					message.mentions = [
						...(message.mentions ?? []),
						{
							id: me.id,
							username: me.username,
							discriminator: me.discriminator,
						},
					]
				return payload
			}),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{
			type: 'switch',
			key: 'noPingOnMyReplies',
			label: "Turn off the mention when I reply",
			subLabel: 'Replies start with the mention turned off.',
		},
		{
			type: 'switch',
			key: 'pingMeOnReplies',
			label: 'Treat replies to me as mentions',
			subLabel: 'Highlights replies to your messages even when the sender turned the mention off. This only changes your app.',
		},
	]),
})
