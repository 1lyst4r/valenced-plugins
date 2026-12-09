// Imports
import { Dispatcher } from '@valenced/discord/common/flux'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { before, instead } from '@valenced/patcher'
import { read, settingsPage, write } from '../../shared/settings'

// Types
interface Settings {
	preset: number | null
}

interface Catalog {
	canUserUse(product: unknown, user?: unknown): boolean
	CLIENT_THEMES: unknown
}

interface Actions {
	updateBackgroundGradientPreset(preset: number): void
	updateMobilePendingThemeIndex(index: number): void
}

// Variables
const defaults: Settings = { preset: null }
const PLAIN_THEMES = 4

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		const unpatches: Array<() => void> = []
		let stopped = false

		const apply = (delay: number) => {
			setTimeout(() => {
				const { preset } = read(jsonStorage, defaults)
				if (!stopped && preset !== null)
					Dispatcher.dispatch({ type: 'UPDATE_BACKGROUND_GRADIENT_PRESET', presetId: preset } as never)
			}, delay)
		}

		cleanup(
			() => {
				stopped = true
				for (const unpatch of unpatches.splice(0)) unpatch()
			},
			getModules(withProps<Catalog>('canUserUse'), catalog => {
				unpatches.push(
					instead(catalog, 'canUserUse', function (args, original) {
						if (args[0] === catalog.CLIENT_THEMES) return true
						return Reflect.apply(original, this, args)
					}),
				)
			}),
			getModules(withProps<Actions>('updateBackgroundGradientPreset'), actions => {
				unpatches.push(
					before(actions, 'updateBackgroundGradientPreset', args => {
						write(jsonStorage, defaults, { preset: args[0] })
						return args
					}),
					before(actions, 'updateMobilePendingThemeIndex', args => {
						if (args[0] < PLAIN_THEMES) write(jsonStorage, defaults, { preset: null })
						return args
					}),
				)
			}),
			onFluxEventDispatched<{ changes?: { appearance?: any } }>('SELECTIVELY_SYNCED_USER_SETTINGS_UPDATE', payload => {
				const appearance = payload.changes?.appearance
				const theme = appearance?.settings?.clientThemeSettings
				if (read(jsonStorage, defaults).preset !== null && theme) {
					appearance.shouldSync = false
					theme.backgroundGradientPresetId = undefined
					apply(0)
				}
				return payload
			}),
			onFluxEventDispatched('CONNECTION_OPEN', payload => {
				apply(1500)
				return payload
			}),
			onFluxEventDispatched('USER_SETTINGS_PROTO_UPDATE', payload => {
				apply(500)
				return payload
			}),
		)

		apply(3000)
	},
	SettingsComponent: settingsPage(defaults, [
		{
			type: 'note',
			text: 'Pick a color theme in Discord under Settings, Appearance. It is remembered and put back every time Discord starts. Only you can see it.',
		},
	]),
})
