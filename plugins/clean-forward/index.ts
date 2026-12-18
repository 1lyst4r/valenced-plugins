// Imports
import type { Message } from '../shared/stores'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	recent: string[]
}

// Variables
let lib: SharedApi
const defaults: Settings = { recent: [] }
const LIMIT = 2000

// Functions
const bodyOf = (message: Message) =>
	[
		lib.stores.noPing(message.content ?? ''),
		...(message.attachments ?? []).map(attachment => attachment.url),
	]
		.filter(Boolean)
		.join('\n')

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		cleanup(
			lib.destinations.trackRecent(jsonStorage, defaults),
			lib.sheet.addMessageActions(
				({ message, channel }) => {
					const body = bodyOf(message)
					if (!body) return []

					return [
						{
							label: 'Clean Forward',
							icon: 'SendMessageIcon',
							onPress() {
								if (body.length > LIMIT) {
									lib.ui.toast('Too long to send as one message')
									return
								}

								const ids = lib.destinations.destinations(channel.id, lib.settings.read(jsonStorage, defaults).recent)

								lib.ui.choose(
									'clean-forward',
									'Clean Forward to',
									ids.map(id => ({
										label: lib.destinations.labelFor(id),
										async onPress() {
											try {
												await lib.modules.sendText(id, body, false)
												lib.ui.toast(`Sent to ${lib.stores.channelName(id)}`)
											} catch (e) {
												lib.ui.toast('Could not forward the message')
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
