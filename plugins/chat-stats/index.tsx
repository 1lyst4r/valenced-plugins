// Imports
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	days: Record<string, number>
	total: number
}

interface Created {
	optimistic?: boolean
	message?: { id: string; flags?: number; author?: { id: string } }
}

// Variables
let lib: SharedApi
const defaults: Settings = { days: {}, total: 0 }
const KEPT = 60
const EPHEMERAL = 64

// Functions
function dayKey(back = 0) {
	const date = new Date()
	date.setDate(date.getDate() - back)
	const two = (value: number) => String(value).padStart(2, '0')
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

function describe({ days, total }: Settings) {
	if (!total) return 'Nothing counted yet. Send a message.'
	const week = Array.from({ length: 7 }, (_, back) => days[dayKey(back)] ?? 0).reduce((sum, count) => sum + count, 0)
	const [bestDay, best] = Object.entries(days).sort((a, b) => b[1] - a[1])[0] ?? ['', 0]

	return [
		`Today: ${days[dayKey()] ?? 0}`,
		`Yesterday: ${days[dayKey(1)] ?? 0}`,
		`Last 7 days: ${week}`,
		`Best day: ${best} (${bestDay})`,
		`All counted: ${total}`,
	].join('\n')
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		const seen = new Set<string>()

		cleanup(
			onFluxEventDispatched<Created>('MESSAGE_CREATE', payload => {
				const { message, optimistic } = payload
				if (!jsonStorage.loaded || optimistic || !message || (message.flags ?? 0) & EPHEMERAL) return payload
				if (message.author?.id !== lib.stores.UserStore().getCurrentUser()?.id || seen.has(message.id)) return payload

				seen.add(message.id)
				if (seen.size > 200) seen.delete(seen.values().next().value!)

				const { days, total } = lib.settings.read(jsonStorage, defaults)
				const today = dayKey()
				const next = { ...days, [today]: (days[today] ?? 0) + 1 }
				for (const old of Object.keys(next).sort().slice(0, -KEPT)) delete next[old]
				lib.settings.write(jsonStorage, defaults, { days: next, total: total + 1 })
				return payload
			}),
			lib.commands.registerCommands(
				[
					{
						name: 'mystats',
						description: 'Show how many messages you send',
						run: () => lib.ui.alert('chat-stats', 'Your messages', describe(lib.settings.read(jsonStorage, defaults))),
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[{ type: 'note', text: 'Counts messages you send while Discord is running on this phone.' }],
		({ values }) => <Design.Text variant="body-md/medium">{describe(values)}</Design.Text>,
	)(props),
})
