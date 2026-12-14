// Imports
import { destinations, labelFor, trackRecent } from '../../shared/destinations'
import { sendText } from '../../shared/modules'
import { read } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { channelName, noPing } from '../../shared/stores'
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

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		cleanup(
			trackRecent(jsonStorage, defaults),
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

								const ids = destinations(channel.id, read(jsonStorage, defaults).recent)

								choose(
									'clean-forward',
									'Clean Forward to',
									ids.map(id => ({
										label: labelFor(id),
										async onPress() {
											try {
												await sendText(id, body, false)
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
