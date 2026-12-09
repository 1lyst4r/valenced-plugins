// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { Design } from '@valenced/discord/design'
import { read, settingsPage, write } from '../../shared/settings'
import { ChannelStore, displayName, DM, UserStore } from '../../shared/stores'
import { toast } from '../../shared/ui'

// Types
interface Streak {
	name: string
	count: number
	last: number
	mine: number
	theirs: number
}

interface Settings {
	streaks: Record<string, Streak>
}

// Variables
const defaults: Settings = { streaks: {} }

// Functions
const today = () => {
	const now = new Date()
	return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		cleanup(
			onFluxEventDispatched<{ message?: any; optimistic?: boolean }>('MESSAGE_CREATE', payload => {
				const { message, optimistic } = payload
				if (optimistic || !message?.author) return payload
				const channel = ChannelStore().getChannel(message.channel_id)
				const other = channel?.type === DM ? channel.recipients?.[0] : undefined
				if (!other) return payload

				const { streaks } = read(jsonStorage, defaults)
				const day = today()
				const streak: Streak = {
					...(streaks[other] ?? { name: '', count: 0, last: 0, mine: 0, theirs: 0 }),
					name: displayName(UserStore().getUser(other)),
				}
				if (message.author.id === other) streak.theirs = day
				else streak.mine = day

				if (streak.mine === day && streak.theirs === day && streak.last !== day) {
					streak.count = streak.last === day - 1 ? streak.count + 1 : 1
					streak.last = day
					if (streak.count > 1)
						toast(`${streak.count} day streak with ${streak.name}`, 'FireIcon')
				}

				write(jsonStorage, defaults, { streaks: { ...streaks, [other]: streak } })
				return payload
			}),
		)
	},
	SettingsComponent: settingsPage(
		defaults,
		[{ type: 'note', text: 'A day counts when you both send a message. Counting starts when the plugin is installed.' }],
		({ values }) => {
			const { TableRow, TableRowGroup, Text } = Design
			const day = today()
			const active = Object.entries(values.streaks)
				.filter(([, streak]) => streak.count && streak.last >= day - 1)
				.sort((a, b) => b[1].count - a[1].count)
			if (!active.length) return <Text variant="text-md/medium">No active streaks.</Text>

			return (
				<TableRowGroup>
					{active.map(([id, streak]) => (
						<TableRow
							key={id}
							label={streak.name}
							subLabel={`${streak.count} day${streak.count === 1 ? '' : 's'}`}
						/>
					))}
				</TableRowGroup>
			)
		},
	),
})
