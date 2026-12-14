// Imports
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import { addToDmRow } from '../../shared/dmrow'
import { openChannel, rest } from '../../shared/modules'
import { read, settingsPage, write } from '../../shared/settings'
import { ChannelStore, displayName, DM, RelationshipStore, UserStore } from '../../shared/stores'
import { textOf } from '../../shared/text'
import type { Message } from '../../shared/stores'

// Types
interface Waiting {
	channelId: string
	name: string
	text: string
	at: number
}

interface Settings {
	waiting: Record<string, Waiting>
}

// Variables
const defaults: Settings = { waiting: {} }
const FIRST_CHECK = 8000
const CHECKED = 15
const PAUSE = 250
const CALL = 3

// Functions
const recentDms = (): string[] =>
	((Stores as unknown as Record<string, any>).PrivateChannelSortStore?.getPrivateChannelIds?.() ?? [])
		.filter((id: string) => ChannelStore().getChannel(id)?.type === DM)
		.slice(0, CHECKED)

function age(at: number) {
	const hours = Math.floor((Date.now() - at) / 3600000)
	if (!(hours >= 1)) return 'just now'
	return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`
}

const fromOther = (message: Message, me: string) =>
	message.type !== CALL && message.author.id !== me && !message.author.bot && !RelationshipStore().isBlocked(message.author.id)

function describe(message: Message) {
	const text = textOf(message).replace(/\s+/g, ' ').slice(0, 40) || 'Attachment'
	const user = UserStore().getUser(message.author.id) ?? message.author
	return { name: displayName(user), text, at: Date.parse(String(message.timestamp)) || Date.now() }
}

async function findWaiting() {
	const me = UserStore().getCurrentUser()?.id
	if (!me) return { waiting: [] as Waiting[], checked: [] as string[] }
	const waiting: Waiting[] = []
	const checked: string[] = []
	let failed = 0

	for (const [index, channelId] of recentDms().entries()) {
		if (index) await new Promise(resolve => setTimeout(resolve, PAUSE))
		try {
			const { body } = await rest<Message[]>('get', {
				url: `/channels/${channelId}/messages`,
				query: { limit: 1 },
			})
			checked.push(channelId)
			const last = body?.[0]
			if (last && fromOther(last, me)) waiting.push({ channelId, ...describe(last) })
		} catch {
			failed++
			if (failed >= 3) break
		}
	}

	return { waiting, checked }
}

function Mark({ storage, channelId }: { storage: any; channelId: string }) {
	storage.use()
	if (!read(storage, defaults).waiting[channelId]) return null
	return (
		<Design.Text variant="text-xs/semibold" color="text-muted" style={{ marginHorizontal: 4 }}>
			Unanswered
		</Design.Text>
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		const update = (change: (waiting: Record<string, Waiting>) => void) => {
			const waiting = { ...read(jsonStorage, defaults).waiting }
			change(waiting)
			write(jsonStorage, defaults, { waiting })
		}

		const timer = setTimeout(async () => {
			const { waiting, checked } = await findWaiting()
			update(current => {
				for (const channelId of checked) delete current[channelId]
				for (const entry of waiting) current[entry.channelId] = entry
			})
		}, FIRST_CHECK)

		cleanup(
			() => clearTimeout(timer),
			addToDmRow(channelId => <Mark key="unanswered" storage={jsonStorage} channelId={channelId} />),
			onFluxEventDispatched<{ message?: Message; optimistic?: boolean }>('MESSAGE_CREATE', payload => {
				const { message } = payload
				const me = UserStore().getCurrentUser()?.id
				if (!message?.author || !me || ChannelStore().getChannel(message.channel_id)?.type !== DM) return payload
				const channelId = message.channel_id
				const waiting = read(jsonStorage, defaults).waiting

				if (message.author.id === me) {
					if (waiting[channelId]) update(current => delete current[channelId])
				} else if (!payload.optimistic && fromOther(message, me)) {
					update(current => {
						current[channelId] = { channelId, ...describe(message) }
					})
				}
				return payload
			}),
		)
	},
	SettingsComponent: settingsPage(
		defaults,
		[{ type: 'note', text: 'DMs where the other person spoke last show "Unanswered" in your DM list. Your 15 most recent DMs are checked when Discord starts.' }],
		({ values }) => {
			const { TableRow, TableRowGroup, Text } = Design
			const waiting = Object.values(values.waiting).sort((a, b) => a.at - b.at)
			if (!waiting.length) return <Text variant="text-md/medium">No unanswered DMs.</Text>

			return (
				<TableRowGroup title="Unanswered">
					{waiting.map(entry => (
						<TableRow
							key={entry.channelId}
							label={`${entry.name} · ${age(entry.at)}`}
							subLabel={entry.text}
							arrow
							onPress={() => openChannel(entry.channelId)}
						/>
					))}
				</TableRowGroup>
			)
		},
	),
})
