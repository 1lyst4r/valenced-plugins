// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { AppState } from 'react-native'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	deafened: string
	muted: string
}

// Variables
let lib: SharedApi
const defaults: Settings = { deafened: '15', muted: 'off' }
const MINUTE = 60000
const OPTIONS = [
	{ label: 'Off', value: 'off' },
	{ label: '5 minutes', value: '5' },
	{ label: '15 minutes', value: '15' },
	{ label: '30 minutes', value: '30' },
	{ label: '1 hour', value: '60' },
]
let deafSince = 0
let muteSince = 0
let timer: ReturnType<typeof setTimeout> | undefined

// Functions
const media = () => lib.stores.storeNamed('MediaEngineStore')

const inCall = () => !!lib.stores.storeNamed('SelectedVoiceChannelStore')?.getVoiceChannelId()

const limit = (value: string) => (value === 'off' ? 0 : Number(value) * MINUTE)

function leave() {
	const voice = lib.modules.findByProps<{ selectVoiceChannel(channelId: string | null): void }>('selectVoiceChannel')
	if (!voice) return lib.ui.toast('Could not leave the call')
	voice.selectVoiceChannel(null)
	lib.ui.toast('Left the call to save battery', 'ClockIcon')
}

function check(storage: any) {
	clearTimeout(timer)
	const now = Date.now()
	const store = media()
	const calling = inCall() && !!store

	deafSince = calling && store.isSelfDeaf?.() ? deafSince || now : 0
	muteSince = calling && store.isSelfMute?.() ? muteSince || now : 0
	if (!calling) return

	const settings = lib.settings.read(storage, defaults)
	const deadlines = [
		deafSince && limit(settings.deafened) ? deafSince + limit(settings.deafened) : 0,
		muteSince && limit(settings.muted) ? muteSince + limit(settings.muted) : 0,
	].filter(Boolean)
	if (!deadlines.length) return

	const next = Math.min(...deadlines)
	if (now >= next) {
		deafSince = 0
		muteSince = 0
		return leave()
	}
	timer = setTimeout(() => check(storage), next - now)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		const update = () => check(jsonStorage)
		const store = media()
		store?.addChangeListener?.(update)
		const state = AppState.addEventListener('change', update)

		cleanup(
			() => {
				clearTimeout(timer)
				deafSince = 0
				muteSince = 0
			},
			() => store?.removeChangeListener?.(update),
			() => state.remove(),
			onFluxEventDispatched('VOICE_CHANNEL_SELECT', payload => {
				Promise.resolve().then(update)
				return payload
			}),
		)
		update()
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(defaults, [
		{
			type: 'note',
			text: 'Plugins cannot turn off the microphone or speaker while you stay in a call. Leaving the call is the only way a plugin can stop them, so this one does that once you have been deafened or muted for the time you pick.',
		},
		{ type: 'choice', key: 'deafened', label: 'Leave when deafened for', options: OPTIONS },
		{ type: 'choice', key: 'muted', label: 'Leave when muted for', options: OPTIONS },
	])(props),
})
