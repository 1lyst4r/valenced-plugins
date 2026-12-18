// Imports
import { Design } from '@valenced/discord/design'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	schedule: string
	applied: string
}

interface ProtoSetting {
	updateSetting?(value: unknown): unknown
}

// Variables
let lib: SharedApi
const defaults: Settings = { schedule: '', applied: '' }

// Functions
function customStatus(): ProtoSetting | undefined {
	const module = lib.modules.findByProps<Record<string, any>>('CustomStatusSetting', 'StatusSetting')
	return (module?.CustomStatusSetting ?? module?.default?.CustomStatusSetting) as ProtoSetting | undefined
}

function parse(schedule: string) {
	return schedule
		.split('\n')
		.flatMap(line => {
			const match = /^\s*(\d{1,2}):(\d{2})\s*(.*)$/.exec(line)
			if (!match) return []
			return [{ at: Number(match[1]) * 60 + Number(match[2]), text: match[3]!.trim().slice(0, 128) }]
		})
		.sort((a, b) => a.at - b.at)
}

const clock = (at: number) => `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`

const serialize = (entries: Array<{ at: number; text: string }>) =>
	entries
		.sort((a, b) => a.at - b.at)
		.map(entry => `${clock(entry.at)} ${entry.text}`.trim())
		.join('\n')

function current(schedule: string) {
	const entries = parse(schedule)
	if (!entries.length) return

	const date = new Date()
	const now = date.getHours() * 60 + date.getMinutes()
	const today = entries.filter(entry => entry.at <= now).pop()
	if (!today) date.setDate(date.getDate() - 1)
	return { ...(today ?? entries[entries.length - 1]!), day: date.toDateString() }
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		let stopped = false

		async function apply() {
			if (!jsonStorage.loaded) return
			const { schedule, applied } = lib.settings.read(jsonStorage, defaults)
			const entry = current(schedule)
			if (!entry) return

			const key = `${entry.day} ${entry.at} ${entry.text}`
			if (key === applied) return
			const setting = customStatus()
			if (typeof setting?.updateSetting !== 'function') return
			await setting.updateSetting(
				entry.text
					? { text: entry.text, emojiId: '0', emojiName: '', expiresAtMs: '0', createdAtMs: String(Date.now()) }
					: undefined,
			)
			await lib.settings.write(jsonStorage, defaults, { applied: key })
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
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[{ type: 'note', text: 'Your custom status changes at these times while Discord is open. Leave the text empty to clear your status.' }],
		({ storage, values }) => {
			const { TableRow, TableRowGroup } = Design
			const entries = parse(values.schedule)
			const save = (next: typeof entries) => lib.settings.write(storage, defaults, { schedule: serialize(next) })

			const add = () =>
				lib.settings.pickTime('status-time', 'Change at', time =>
					lib.ui.prompt('status-text', `Status at ${time}`, '', text => {
						const [hours, minutes] = time.split(':').map(Number)
						const at = hours! * 60 + minutes!
						save([...entries.filter(entry => entry.at !== at), { at, text: text.trim().slice(0, 128) }])
					}),
				)

			const remove = (at: number) =>
				lib.ui.alert('status-remove', `Remove ${clock(at)}?`, 'This change will no longer happen.', [
					{ text: 'Remove', variant: 'destructive', onPress: () => save(entries.filter(entry => entry.at !== at)) },
					{ text: 'Cancel' },
				])

			return (
				<TableRowGroup title="Schedule">
					{entries.map(entry => (
						<TableRow
							key={entry.at}
							label={clock(entry.at)}
							subLabel={entry.text || 'Clear status'}
							onPress={() => remove(entry.at)}
						/>
					))}
					<TableRow label="Add a change" arrow onPress={add} />
				</TableRowGroup>
			)
		},
	)(props),
})
