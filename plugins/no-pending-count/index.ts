// Imports
import { getStore } from '@valenced/discord/flux'
import { instead } from '@valenced/patcher'
import { read, settingsPage } from '../../shared/settings'

// Types
interface Settings {
	friendRequests: boolean
	messageRequests: boolean
}

// Variables
const defaults: Settings = { friendRequests: true, messageRequests: true }

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		const zero = (storeName: string, method: string, key: keyof Settings) => {
			cleanup(
				getStore(storeName, (store: any) => {
					cleanup(
						instead(store as Record<string, () => number>, method, function (args, original) {
							return read(jsonStorage, defaults)[key]
								? 0
								: Reflect.apply(original, this, args)
						}),
					)
					store.emitChange?.()
				}),
			)
		}

		zero('RelationshipStore', 'getPendingCount', 'friendRequests')
		zero('MessageRequestStore', 'getMessageRequestsCount', 'messageRequests')
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'switch', key: 'friendRequests', label: 'Hide the friend request badge' },
		{ type: 'switch', key: 'messageRequests', label: 'Hide the message request badge' },
	]),
})
