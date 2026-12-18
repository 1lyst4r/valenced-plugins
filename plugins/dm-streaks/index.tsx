// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import type { Message } from '../shared/stores'
import type { SharedApi } from '../shared'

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
let lib: SharedApi
const defaults: Settings = { streaks: {} }
const blank: Streak = { name: '', count: 0, last: 0, mine: 0, theirs: 0 }
const FIRST_CHECK = 12000
const CHECKED = 15
const PAUSE = 250
const PAGES = 5
const LIMIT = 100
const CALL = 3

// Functions
const dayOf = (date = new Date()) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
const today = () => dayOf()
const sentOn = (message: Message) => dayOf(new Date(String(message.timestamp)))
const pause = () => new Promise(resolve => setTimeout(resolve, PAUSE))

function record(streak: Streak, fromThem: boolean, day: number) {
	if (fromThem) streak.theirs = day
	else streak.mine = day
	if (streak.mine !== day || streak.theirs !== day || streak.last === day) return false
	streak.count = streak.last === day - 1 ? streak.count + 1 : 1
	streak.last = day
	return true
}

async function history(channelId: string, since?: number) {
	const messages: Message[] = []
	let before: string | undefined
	for (let page = 0; page < PAGES; page++) {
		if (page) await pause()
		const { body } = await lib.modules.rest<Message[]>('get', {
			url: `/channels/${channelId}/messages`,
			query: before ? { limit: LIMIT, before } : { limit: LIMIT },
		})
		const batch = body ?? []
		messages.push(...batch)
		const oldest = batch[batch.length - 1]
		if (!oldest || batch.length < LIMIT) break
		if (since === undefined || sentOn(oldest) <= since) return { messages, partial: since === undefined }
		before = oldest.id
		if (page === PAGES - 1) return { messages, partial: true }
	}
	return { messages, partial: false }
}

function replay(streak: Streak, messages: Message[], me: string, them: string, partial: boolean) {
	const sent = messages
		.filter(message => message.type !== CALL && (message.author.id === me || message.author.id === them))
		.map(message => ({ day: sentOn(message), fromThem: message.author.id === them }))
		.reverse()
	if (partial && streak.count && sent.length && sent[0]!.day > streak.last) streak.last = sent[0]!.day
	for (const { day, fromThem } of sent) if (day > streak.last) record(streak, fromThem, day)
}

function dmsToCheck(streaks: Record<string, Streak>) {
	const channels = lib.stores.ChannelStore() as unknown as { getDMFromUserId?(userId: string): string | undefined }
	const recent: string[] = (Stores as unknown as Record<string, any>).PrivateChannelSortStore?.getPrivateChannelIds?.() ?? []
	const tracked = Object.entries(streaks)
		.filter(([, streak]) => streak.count && streak.last >= today() - 7)
		.map(([userId]) => channels.getDMFromUserId?.(userId))
	return new Set(
		[...recent.filter(id => lib.stores.ChannelStore().getChannel(id)?.type === lib.stores.DM).slice(0, CHECKED), ...tracked].filter(
			(id): id is string => !!id,
		),
	)
}

async function catchUp(storage: any, stopped: () => boolean) {
	const me = lib.stores.UserStore().getCurrentUser()?.id
	if (!me || !storage.loaded) return
	let failed = 0

	for (const channelId of dmsToCheck(lib.settings.read(storage, defaults).streaks)) {
		const channel = lib.stores.ChannelStore().getChannel(channelId)
		const them = channel?.type === lib.stores.DM ? channel.recipients?.[0] : undefined
		if (!them || lib.stores.UserStore().getUser(them)?.bot) continue
		try {
			const known = lib.settings.read(storage, defaults).streaks[them]
			const { messages, partial } = await history(channelId, known?.count ? known.last : undefined)
			if (stopped()) return
			const { streaks } = lib.settings.read(storage, defaults)
			const before = streaks[them] ?? blank
			const streak: Streak = { ...before, name: lib.stores.displayName(lib.stores.UserStore().getUser(them)) }
			replay(streak, messages, me, them, partial)
			streak.mine = Math.max(streak.mine, before.mine)
			streak.theirs = Math.max(streak.theirs, before.theirs)
			if (streak.mine || streak.theirs) lib.settings.write(storage, defaults, { streaks: { ...streaks, [them]: streak } })
		} catch {
			if (++failed >= 3) return
		}
		await pause()
	}
}

function activeStreak(streaks: Record<string, Streak>, userId: string) {
	const streak = streaks[userId]
	return streak?.count && streak.last >= today() - 1 ? streak : undefined
}

function Flame({ storage, userId, size }: { storage: any; userId: string; size: 'sm' | 'md' }) {
	storage.use()
	const streak = activeStreak(lib.settings.read(storage, defaults).streaks, userId)
	if (!streak) return null
	const waiting = streak.last < today()

	return (
		<Design.Text
			variant={size === 'sm' ? 'body-xs/semibold' : 'body-sm/semibold'}
			color={waiting ? 'text-muted' : 'text-normal'}
			accessibilityLabel={`${streak.count} day streak${waiting ? ', not kept today yet' : ''}`}
			style={{ marginHorizontal: 4 }}
		>
			{`🔥${streak.count}${waiting ? '⌛' : ''}`}
		</Design.Text>
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		const friendIn = (channelId: string) => {
			const channel = lib.stores.ChannelStore().getChannel(channelId)
			return channel?.type === lib.stores.DM ? channel.recipients?.[0] : undefined
		}
		const flame = (size: 'sm' | 'md') => (channelId: string) => {
			const userId = friendIn(channelId)
			return userId ? <Flame key="streak" storage={jsonStorage} userId={userId} size={size} /> : null
		}

		let stopped = false
		const timer = setTimeout(() => catchUp(jsonStorage, () => stopped), FIRST_CHECK)

		cleanup(
			() => {
				stopped = true
				clearTimeout(timer)
			},
			lib.dmrow.addToDmRow(flame('sm')),
			lib.dmrow.addToDmHeader(flame('md')),
			onFluxEventDispatched<{ message?: any; optimistic?: boolean }>('MESSAGE_CREATE', payload => {
				const { message, optimistic } = payload
				if (!jsonStorage.loaded || optimistic || !message?.author || message.type === CALL) return payload
				const channel = lib.stores.ChannelStore().getChannel(message.channel_id)
				const other = channel?.type === lib.stores.DM ? channel.recipients?.[0] : undefined
				if (!other || lib.stores.UserStore().getUser(other)?.bot) return payload

				const { streaks } = lib.settings.read(jsonStorage, defaults)
				const streak: Streak = { ...(streaks[other] ?? blank), name: lib.stores.displayName(lib.stores.UserStore().getUser(other)) }
				if (record(streak, message.author.id === other, today()) && streak.count > 1)
					lib.ui.toast(`${streak.count} day streak with ${streak.name}`, 'FireIcon')

				lib.settings.write(jsonStorage, defaults, { streaks: { ...streaks, [other]: streak } })
				return payload
			}),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[{ type: 'note', text: 'Streaks show as 🔥 next to names in your DM list and at the top of the DM. ⌛ means nobody kept it going today yet. A day counts when you both send a message. Recent DMs are checked when Discord starts, so messages from your other devices count too.' }],
		({ values }) => {
			const { TableRow, TableRowGroup, Text } = Design
			const day = today()
			const active = Object.entries(values.streaks)
				.filter(([, streak]) => streak.count && streak.last >= day - 1)
				.sort((a, b) => b[1].count - a[1].count)
			if (!active.length) return <Text variant="body-md/medium">No active streaks.</Text>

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
	)(props),
})
