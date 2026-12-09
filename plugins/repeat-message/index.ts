// Imports
import { sendText } from '../../shared/modules'
import { addMessageActions } from '../../shared/sheet'

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			addMessageActions(
				({ message, channel }) =>
					message.content
						? [
								{
									label: 'Send Again',
									icon: 'RetryIcon',
									onPress: () => sendText(channel.id, message.content),
								},
							]
						: [],
				error => plugin.reportError(error),
			),
		)
	},
})
