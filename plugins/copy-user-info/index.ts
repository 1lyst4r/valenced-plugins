// Imports
import { addMessageActions } from '../../shared/sheet'
import { copy } from '../../shared/ui'

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			addMessageActions(
				({ message }) => {
					const { id } = message.author
					return [
						{
							label: 'Copy Profile Link',
							icon: 'LinkIcon',
							onPress: () => copy(`https://discord.com/users/${id}`, 'Copied profile link'),
						},
						{
							label: 'Copy Mention',
							icon: 'AtIcon',
							onPress: () => copy(`<@${id}>`, 'Copied mention'),
						},
						{
							label: 'Copy Author ID',
							icon: 'IdIcon',
							onPress: () => copy(id, 'Copied user ID'),
						},
					]
				},
				error => plugin.reportError(error),
			),
		)
	},
})
