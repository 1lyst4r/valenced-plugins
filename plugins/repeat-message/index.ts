// Imports
import { sendText } from '../../shared/modules'
import { addMessageActions } from '../../shared/sheet'
import { noPing, UserStore } from '../../shared/stores'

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
									onPress: () =>
										sendText(
											channel.id,
											message.author.id === UserStore().getCurrentUser()?.id ? message.content : noPing(message.content),
										),
								},
							]
						: [],
				error => plugin.reportError(error),
			),
		)
	},
})
