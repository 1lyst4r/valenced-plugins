// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'

// Plugin
export default plugin({
	start({ cleanup }) {
		cleanup(
			getModules(
				withProps<{ maybeAutoUpgradeChannel(channelId: string): unknown }>('maybeAutoUpgradeChannel'),
				module => {
					cleanup(instead(module, 'maybeAutoUpgradeChannel', () => false))
				},
			),
		)
	},
})
