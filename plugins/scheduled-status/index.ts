// Imports
import { findByProps } from '../../shared/modules'
import { read, settingsPage, write } from '../../shared/settings'

// Types
interface Settings {
	schedule: string
	applied: string
}

interface ProtoSetting {
	updateSetting?(value: unknown): unknown
}

// Variables
const defaults: Settings = { schedule: '', applied: '' }

// Functions
function customStatus(): ProtoSetting | undefined {
	const module = findByProps<Record<string, any>>('CustomStatusSetting', 'StatusSetting')
	return (module?.CustomStatusSetting ?? module?.default?.CustomStatusSetting) as ProtoSetting | undefined
}

function current(schedule: string) {
	const entries = schedule
		.split('\n')
		.flatMap(line => {
			const match = /^\s*(\d{1,2}):(\d{2})\s*(.*)$/.exec(line)
			if (!match) return []
			return [{ at: Number(match[1]) * 60 + Number(match[2]), text: match[3]!.trim().slice(0, 128) }]
		})
		.sort((a, b) => a.at - b.at)
	if (!entries.length) return

	const date = new Date()
	const now = date.getHours() * 60 + date.getMinutes()
	return entries.filter(entry => entry.at <= now).pop() ?? entries[entries.length - 1]
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		let stopped = false

		async function apply() {
			if (!jsonStorage.loaded) return
			const { schedule, applied } = read(jsonStorage, defaults)
			const entry = current(schedule)
			if (!entry) return

			const key = `${entry.at} ${entry.text}`
			if (key === applied) return
			const setting = customStatus()
			if (typeof setting?.updateSetting !== 'function') throw new Error('Custom status setting not found')
			await setting.updateSetting(
				entry.text
					? { text: entry.text, emojiId: '0', emojiName: '', expiresAtMs: '0', createdAtMs: String(Date.now()) }
					: undefined,
			)
			await write(jsonStorage, defaults, { applied: key })
		}

		function tick() {
			if (stopped) return
			apply()
				.catch(e => console.warn(String(e)))
				.then(() => setTimeout(tick, 60000))
		}

		setTimeout(tick, 15000)
		cleanup(() => {
			stopped = true
		})
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'note', text: 'One change per line: a 24-hour time, then the status text. A time with no text clears your status. Changes happen only while Discord is running.' },
		{ type: 'text', key: 'schedule', label: 'Schedule', multiline: true, placeholder: '09:00 Working' },
	]),
})
