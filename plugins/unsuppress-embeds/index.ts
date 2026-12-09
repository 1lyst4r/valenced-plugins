// Imports
import { rest } from '../../shared/modules'
import { addMessageActions } from '../../shared/sheet'
import { toast } from '../../shared/ui'

// Variables
const SUPPRESS_EMBEDS = 1 << 2
const NATIVE = /^(?:remove|suppress|hide) embeds?$/i

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			addMessageActions(
				({ message, channel }) => {
					const suppressed = (message.flags & SUPPRESS_EMBEDS) !== 0
					if (!suppressed && !message.embeds?.length) return []

					return [
						{
							label: suppressed ? 'Restore Embeds' : 'Remove Embeds',
							icon: suppressed ? 'EyeIcon' : 'EyeSlashIcon',
							danger: !suppressed,
							belowDelete: !suppressed,
							async onPress() {
								try {
									await rest('patch', {
										url: `/channels/${channel.id}/messages/${message.id}`,
										body: { flags: message.flags ^ SUPPRESS_EMBEDS },
									})
								} catch {
									toast('You need permission to change embeds on this message')
								}
							},
						},
					]
				},
				error => plugin.reportError(error),
				NATIVE,
			),
		)
	},
})
