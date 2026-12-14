// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { read, settingsPage } from '../../shared/settings'
import { ChannelStore, channelName, storeNamed, UserStore } from '../../shared/stores'
import { toast } from '../../shared/ui'

// Types
interface Settings {
	minimum: string
}

// Variables
const defaults: Settings = { minimum: '10' }
const SEND = 0
const SETTLE = 500
const TICK = 1000
const EVENTS = ['MESSAGE_CREATE', 'SLOWMODE_RESET_COOLDOWN', 'SLOWMODE_SET_COOLDOWN']

// Functions
const remaining = (channelId: string) =>
	Number(storeNamed('SlowmodeStore')?.getSlowmodeCooldownGuess?.(channelId, SEND) ?? 0)

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		const timers = new Map<string, ReturnType<typeof setTimeout>>()
		let active = true

		const wait = (channelId: string, ms: number) =>
			timers.set(channelId, setTimeout(() => done(channelId), Math.min(ms, TICK) + SETTLE))

		const done = (channelId: string) => {
			timers.delete(channelId)
			if (!active) return
			const ms = remaining(channelId)
			if (ms > 0) wait(channelId, ms)
			else toast(`Your turn in ${channelName(channelId)}`, 'ClockIcon')
		}

		const check = (channelId: string) => {
			try {
				if (!active || timers.has(channelId)) return
				const slowmode: number = (ChannelStore().getChannel(channelId) as any)?.rateLimitPerUser ?? 0
				if (!slowmode || slowmode < Number(read(jsonStorage, defaults).minimum)) return
				const ms = remaining(channelId)
				if (ms > 0) wait(channelId, ms)
			} catch (e) {
				plugin.reportError(String(e))
			}
		}

		cleanup(
			...EVENTS.map(type =>
				onFluxEventDispatched<any>(type, payload => {
					if (type === 'MESSAGE_CREATE' && payload.message?.author?.id !== UserStore().getCurrentUser()?.id)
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
	SettingsComponent: settingsPage(defaults, [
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
	]),
})
