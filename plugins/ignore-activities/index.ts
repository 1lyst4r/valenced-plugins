// Imports
import { getStore } from '@valenced/discord/flux'
import { safeInstead } from '../../shared/patch'
import { list, read, settingsPage } from '../../shared/settings'

// Types
interface Settings {
	names: string
	games: boolean
	listening: boolean
}

interface Activity {
	name: string
	type: number
}

// Variables
const defaults: Settings = { names: '', games: false, listening: false }
const PLAYING = 0
const LISTENING = 2
const CUSTOM_STATUS = 4

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		const hidden = (activity: Activity) => {
			if (activity.type === CUSTOM_STATUS) return false
			const { names, games, listening } = read(jsonStorage, defaults)
			return (
				(games && activity.type === PLAYING) ||
				(listening && activity.type === LISTENING) ||
				list(names).includes(activity.name?.toLowerCase())
			)
		}

		cleanup(
			getStore('LocalActivityStore', (store: any) => {
				cleanup(
					safeInstead(store as Record<string, () => Activity[]>, 'getActivities', function (args, original) {
						const activities = Reflect.apply(original, this, args) as Activity[]
						return activities.some(hidden)
							? activities.filter(activity => !hidden(activity))
							: activities
					}),
					safeInstead(
						store as Record<string, () => Activity | undefined>,
						'getPrimaryActivity',
						function (args, original) {
							const activity = Reflect.apply(original, this, args) as Activity | undefined
							return activity && hidden(activity) ? undefined : activity
						},
					),
				)
			}),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'text', key: 'names', label: 'Activity names to hide', multiline: true, placeholder: 'Spotify' },
		{ type: 'switch', key: 'games', label: 'Hide all games' },
		{ type: 'switch', key: 'listening', label: 'Hide all listening activities' },
	]),
})
