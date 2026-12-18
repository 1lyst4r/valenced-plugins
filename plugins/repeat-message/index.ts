// Imports
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		cleanup(
			lib.sheet.addMessageActions(
				({ message, channel }) =>
					message.content
						? [
								{
									label: 'Send Again',
									icon: 'RetryIcon',
									onPress: () =>
										lib.modules.sendText(
											channel.id,
											message.author.id === lib.stores.UserStore().getCurrentUser()?.id ? message.content : lib.stores.noPing(message.content),
										),
								},
							]
						: [],
				error => plugin.reportError(error),
			),
		)
	},
})
