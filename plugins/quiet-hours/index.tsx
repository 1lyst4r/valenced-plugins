// Imports
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	from: string
	to: string
	guilds: string[]
	muted: string[]
}

// Variables
let lib: SharedApi
const defaults: Settings = { from: '23:00', to: '07:00', guilds: [], muted: [] }

// Functions
function minutes(value: string) {
	const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
	if (!match) return null
	return Number(match[1]) * 60 + Number(match[2])
}

function isQuiet({ from, to }: Settings) {
	const start = minutes(from)
	const end = minutes(to)
	if (start === null || end === null || start === end) return false
	const date = new Date()
	const now = date.getHours() * 60 + date.getMinutes()
	return start < end ? now >= start && now < end : now >= start || now < end
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		let stopped = false

		const setMuted = (guildId: string, muted: boolean) => {
			const actions = lib.modules.findByProps<{
				updateGuildNotificationSettings(guildId: string, settings: { muted: boolean }): unknown
			}>('updateGuildNotificationSettings')
			actions?.updateGuildNotificationSettings(guildId, { muted })
			return !!actions
		}

		const apply = () => {
			if (!jsonStorage.loaded) return
			const settings = lib.settings.read(jsonStorage, defaults)
			const GuildSettings = (Stores as unknown as Record<string, { isMuted(guildId: string): boolean }>)
				.UserGuildSettingsStore
			if (!GuildSettings) return

			const wanted = isQuiet(settings) ? settings.guilds : []
			const muted = new Set(settings.muted)
			let changed = false

			for (const guildId of wanted) {
				if (muted.has(guildId) || GuildSettings.isMuted(guildId)) continue
				if (!setMuted(guildId, true)) continue
				muted.add(guildId)
				changed = true
			}
			for (const guildId of muted) {
				if (wanted.includes(guildId) || !setMuted(guildId, false)) continue
				muted.delete(guildId)
				changed = true
			}
			if (changed) lib.settings.write(jsonStorage, defaults, { muted: [...muted] })
		}

		const tick = () => {
			if (stopped) return
			apply()
			setTimeout(tick, 60000)
		}
		setTimeout(tick, 10000)
		cleanup(() => {
			stopped = true
			if (!jsonStorage.loaded) return
			const { muted } = lib.settings.read(jsonStorage, defaults)
			const left = muted.filter(guildId => !setMuted(guildId, false))
			if (left.length !== muted.length) lib.settings.write(jsonStorage, defaults, { muted: left })
		})
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[
			{ type: 'note', text: 'Mutes the servers you pick during these hours while Discord is open. Servers you muted yourself stay muted.' },
			{ type: 'section', title: 'Hours' },
			{ type: 'time', key: 'from', label: 'Start' },
			{ type: 'time', key: 'to', label: 'End' },
		],
		({ storage, values }) => {
			const { TableRowGroup, TableSwitchRow } = Design
			return (
				<TableRowGroup title="Servers">
					{Object.values(lib.stores.GuildStore().getGuilds()).map(guild => (
						<TableSwitchRow
							key={guild.id}
							label={guild.name}
							value={values.guilds.includes(guild.id)}
							onValueChange={enabled =>
								lib.settings.write(storage, defaults, {
									guilds: enabled
										? [...values.guilds, guild.id]
										: values.guilds.filter(id => id !== guild.id),
								})
							}
						/>
					))}
				</TableRowGroup>
			)
		},
	)(props),
})
