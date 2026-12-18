// Imports
import { Dispatcher } from '@valenced/discord/common/flux'
import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import type { SharedApi } from '../shared'

// Types
interface MediaEngine {
	isSelfMute(): boolean
	isVideoEnabled?(): boolean
}

interface AudioActions {
	toggleSelfMute(options?: object): void
}

// Variables
let lib: SharedApi
let active = false
let joining = false
let channel: string | null | undefined

// Functions
const media = () => (Stores as unknown as Record<string, MediaEngine | undefined>).MediaEngineStore

function mute() {
	const actions = lib.modules.findByProps<AudioActions>('toggleSelfMute')
	try {
		actions?.toggleSelfMute()
	} catch {
		actions?.toggleSelfMute({ context: 'default' })
	}
}

function lock() {
	const store = media()
	if (!active || !store) return
	if (!store.isSelfMute()) mute()
	if (store.isVideoEnabled?.()) Dispatcher.dispatch({ type: 'MEDIA_ENGINE_SET_VIDEO_ENABLED', enabled: false } as never)
}

// Plugin
export default plugin({
	start({ shared, cleanup }) {
		lib = shared
		active = true
		joining = true
		channel = (Stores as unknown as { SelectedChannelStore?: { getVoiceChannelId(): string | null } }).SelectedChannelStore?.getVoiceChannelId()

		cleanup(
			() => {
				active = false
			},
			onFluxEventDispatched<{ channelId?: string | null }>('VOICE_CHANNEL_SELECT', payload => {
				if (payload.channelId && payload.channelId !== channel) {
					joining = true
					Promise.resolve().then(lock)
				}
				channel = payload.channelId
				return payload
			}),
			onFluxEventDispatched<{ state?: string }>('RTC_CONNECTION_STATE', payload => {
				if (joining && payload.state === 'RTC_CONNECTED') {
					joining = false
					Promise.resolve().then(lock)
				}
				return payload
			}),
		)
		lock()
	},
})
