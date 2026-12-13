// Imports
import { Dispatcher } from '@valenced/discord/common/flux'
import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import { findByProps } from '../../shared/modules'
import { toast } from '../../shared/ui'

// Types
interface MediaEngine {
	isSelfMute(): boolean
	isVideoEnabled?(): boolean
	addChangeListener(listener: () => void): void
	removeChangeListener(listener: () => void): void
}

interface AudioActions {
	toggleSelfMute(options?: object): void
}

// Variables
let active = false
let queued = false

// Functions
const media = () => (Stores as unknown as Record<string, MediaEngine | undefined>).MediaEngineStore

function mute() {
	const actions = findByProps<AudioActions>('toggleSelfMute')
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

function check() {
	if (queued) return
	queued = true
	Promise.resolve().then(() => {
		queued = false
		lock()
	})
}

function refuse(text: string) {
	toast(text)
	return undefined as never
}

// Plugin
export default plugin({
	start({ cleanup }) {
		active = true
		const store = media()
		store?.addChangeListener(check)

		cleanup(
			() => {
				active = false
				store?.removeChangeListener(check)
			},
			onFluxEventDispatched('AUDIO_TOGGLE_SELF_MUTE', payload =>
				media()?.isSelfMute() ? refuse('Media Lock is keeping your mic muted') : payload,
			),
			onFluxEventDispatched<{ enabled?: boolean }>('MEDIA_ENGINE_SET_VIDEO_ENABLED', payload =>
				payload.enabled ? refuse('Media Lock is keeping your camera off') : payload,
			),
			...['VOICE_CHANNEL_SELECT', 'RTC_CONNECTION_STATE', 'RTC_CONNECTION_CLIENT_CONNECT'].map(type =>
				onFluxEventDispatched(type as never, payload => {
					check()
					return payload
				}),
			),
		)
		lock()
	},
})
