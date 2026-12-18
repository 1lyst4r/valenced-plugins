// Imports
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi
const SUPPRESS_EMBEDS = 1 << 2
const NATIVE = /^(?:remove|suppress|hide) embeds?$/i

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		cleanup(
			lib.sheet.addMessageActions(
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
									await lib.modules.rest('patch', {
										url: `/channels/${channel.id}/messages/${message.id}`,
										body: { flags: message.flags ^ SUPPRESS_EMBEDS },
									})
								} catch {
									lib.ui.toast('You need permission to change embeds on this message')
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
