// Imports
import { insertIntoInput } from '../../shared/modules'
import { addMessageActions } from '../../shared/sheet'
import { toast } from '../../shared/ui'

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			addMessageActions(
				({ message, channel }) => [
					{
						label: 'Mention Author',
						icon: 'AtIcon',
						onPress() {
							if (!insertIntoInput(channel.id, `<@${message.author.id}> `))
								toast('Could not find the chat box')
						},
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
})
