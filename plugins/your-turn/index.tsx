// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	minimum: string
}

// Variables
let lib: SharedApi
const defaults: Settings = { minimum: '10' }
const SEND = 0
const SETTLE = 500
const TICK = 1000
const EVENTS = ['MESSAGE_CREATE', 'SLOWMODE_RESET_COOLDOWN', 'SLOWMODE_SET_COOLDOWN']

// Functions
const remaining = (channelId: string) =>
	Number(lib.stores.storeNamed('SlowmodeStore')?.getSlowmodeCooldownGuess?.(channelId, SEND) ?? 0)

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		const timers = new Map<string, ReturnType<typeof setTimeout>>()
		let active = true

		const wait = (channelId: string, ms: number) =>
			timers.set(channelId, setTimeout(() => done(channelId), Math.min(ms, TICK) + SETTLE))

		const done = (channelId: string) => {
			timers.delete(channelId)
			if (!active) return
			const ms = remaining(channelId)
			if (ms > 0) wait(channelId, ms)
			else lib.ui.toast(`Your turn in ${lib.stores.channelName(channelId)}`, 'ClockIcon')
		}

		const check = (channelId: string) => {
			try {
				if (!active || timers.has(channelId)) return
				const slowmode: number = (lib.stores.ChannelStore().getChannel(channelId) as any)?.rateLimitPerUser ?? 0
				if (!slowmode || slowmode < Number(lib.settings.read(jsonStorage, defaults).minimum)) return
				const ms = remaining(channelId)
				if (ms > 0) wait(channelId, ms)
			} catch (e) {
				plugin.reportError(String(e))
			}
		}

		cleanup(
			...EVENTS.map(type =>
				onFluxEventDispatched<any>(type, payload => {
					if (type === 'MESSAGE_CREATE' && payload.message?.author?.id !== lib.stores.UserStore().getCurrentUser()?.id)
						return payload
					const channelId = payload.channelId ?? payload.message?.channel_id
					if (channelId) setTimeout(() => check(channelId), SETTLE)
					return payload
				}),
			),
			() => {
				active = false
				timers.forEach(clearTimeout)
				timers.clear()
			},
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(defaults, [
		{
			type: 'choice',
			key: 'minimum',
			label: 'Tell me for',
			options: [
				{ label: 'Any slowmode', value: '0' },
				{ label: '10 seconds or longer', value: '10' },
				{ label: '1 minute or longer', value: '60' },
			],
		},
	])(props),
})
