// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'

// Types
interface ApiAttachment {
	filename: string
	content_type?: string
	description?: string
}

// Functions
function describe(message: { attachments?: ApiAttachment[] } | undefined) {
	for (const attachment of message?.attachments ?? []) {
		if (attachment.description) continue
		const isGif = attachment.content_type === 'image/gif' || /\.gif$/i.test(attachment.filename)
		if (!isGif) continue
		const name = attachment.filename.replace(/\.gif$/i, '').replace(/[_-]+/g, ' ').trim()
		if (name) attachment.description = name
	}
}

// Plugin
export default plugin({
	start({ cleanup }) {
		cleanup(
			onFluxEventDispatched<{ message?: any }>('MESSAGE_CREATE', payload => {
				describe(payload.message)
				return payload
			}),
			onFluxEventDispatched<{ messages?: any[] }>('LOAD_MESSAGES_SUCCESS', payload => {
				for (const message of payload.messages ?? []) describe(message)
				return payload
			}),
		)
	},
})
