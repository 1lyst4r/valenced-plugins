// Imports
import { AlertActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { read, settingsPage } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { ChannelStore, MessageStore, UserStore, displayName } from '../../shared/stores'
import { copy, toast } from '../../shared/ui'
import type { Channel, Message, User } from '../../shared/stores'

// Types
interface Settings {
	names: boolean
	times: boolean
}

// Variables
const defaults: Settings = { names: true, times: false }
const STEP = 25
const PREVIEW = 80

// Functions
const storeNamed = (name: string) => (Stores as unknown as Record<string, any>)[name]

const order = (a: Message, b: Message) => a.id.length - b.id.length || a.id.localeCompare(b.id)

function nameOf(userId: string, guildId?: string | null, author?: User) {
	const nick = guildId ? storeNamed('GuildMemberStore')?.getNick?.(guildId, userId) : undefined
	return (nick as string | undefined) || displayName(UserStore().getUser(userId) ?? author)
}

function clean(content: string, guildId?: string | null) {
	return content
		.replace(/<@!?(\d+)>/g, (_, id: string) => `@${nameOf(id, guildId)}`)
		.replace(/<#(\d+)>/g, (_, id: string) => `#${ChannelStore().getChannel(id)?.name ?? 'channel'}`)
		.replace(/<@&(\d+)>/g, (_, id: string) => `@${storeNamed('GuildRoleStore')?.getRole?.(guildId, id)?.name ?? 'role'}`)
		.replace(/<a?(:\w+:)\d+>/g, '$1')
		.replace(/<t:(-?\d+)(?::\w)?>/g, (_, seconds: string) => new Date(Number(seconds) * 1000).toLocaleString())
}

function textOf(message: Message, guildId?: string | null) {
	const forwarded = message.messageSnapshots?.[0]?.message
	const source = forwarded ?? message
	const parts: string[] = [
		clean(source.content ?? '', guildId),
		...(source.attachments ?? []).map((file: { filename: string }) => `[${file.filename}]`),
		...(source.stickerItems ?? []).map((sticker: { name: string }) => `[sticker: ${sticker.name}]`),
	]
	const poll = source.poll?.question?.text
	if (poll) parts.push(`[poll: ${poll}]`)

	if (!parts.some(Boolean)) {
		const embed = source.embeds?.[0]
		for (const part of [embed?.rawTitle ?? embed?.title, embed?.rawDescription ?? embed?.description])
			if (typeof part === 'string') parts.push(clean(part, guildId))
	}

	const text = parts.filter(Boolean).join('\n') || '(no text)'
	return forwarded ? `(forwarded) ${text}` : text
}

function format(messages: Message[], settings: Settings, guildId?: string | null) {
	return [...messages]
		.sort(order)
		.map(message => {
			const prefix = [
				settings.times && `[${new Date(message.timestamp as string).toLocaleString()}]`,
				settings.names && `${nameOf(message.author.id, guildId, message.author)}:`,
			]
				.filter(Boolean)
				.join(' ')
			const text = textOf(message, guildId)
			return prefix ? `${prefix} ${text}` : text
		})
		.join('\n')
}

function Picker({ start, channel, picked }: { start: Message; channel: Channel; picked: Map<string, Message> }) {
	const { TableCheckboxRow, TableRow, TableRowGroup } = Design
	const [earlier, setEarlier] = useState(0)
	const [later, setLater] = useState(STEP)
	const [, setTick] = useState(0)

	const loaded = [...(MessageStore().getMessages(channel.id)?.toArray() ?? [])].sort(order)
	const found = loaded.findIndex(message => message.id === start.id)
	const all = found < 0 ? [start] : loaded
	const at = Math.max(0, found)
	const from = Math.max(0, at - earlier)
	const shown = all.slice(from, at + later)

	const toggle = (message: Message) => {
		if (!picked.delete(message.id)) picked.set(message.id, message)
		setTick(tick => tick + 1)
	}

	return (
		<ScrollView style={{ maxHeight: 360 }}>
			<TableRowGroup>
				{from > 0 && <TableRow key="earlier" label="Show earlier" onPress={() => setEarlier(count => count + STEP)} />}
				{shown.map(message => (
					<TableCheckboxRow
						key={message.id}
						value={message.id}
						label={nameOf(message.author.id, channel.guild_id, message.author)}
						subLabel={textOf(message, channel.guild_id).replace(/\s+/g, ' ').slice(0, PREVIEW)}
						checked={picked.has(message.id)}
						onPress={() => toggle(message)}
					/>
				))}
				{at + later < all.length && <TableRow key="later" label="Show later" onPress={() => setLater(count => count + STEP)} />}
			</TableRowGroup>
		</ScrollView>
	)
}

function open(message: Message, channel: Channel, settings: () => Settings) {
	const { AlertModal, AlertActionButton } = Design
	const picked = new Map([[message.id, message]])

	AlertActionCreators.openAlert(
		'multi-copy',
		<AlertModal
			title="Multi Copy"
			content="Tick the messages you want."
			extraContent={<Picker start={message} channel={channel} picked={picked} />}
			actions={
				<>
					<AlertActionButton
						text="Copy"
						variant="primary"
						onPress={() => {
							if (!picked.size) return toast('No messages ticked')
							copy(
								format([...picked.values()], settings(), channel.guild_id),
								picked.size === 1 ? '1 message copied' : `${picked.size} messages copied`,
							)
						}}
					/>
					<AlertActionButton text="Cancel" variant="secondary" />
				</>
			}
		/>,
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		cleanup(
			addMessageActions(
				({ message, channel }) => [
					{
						label: 'Multi Copy',
						icon: 'CopyIcon',
						onPress: () => open(message, channel, () => read(jsonStorage, defaults)),
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'switch', key: 'names', label: 'Include names' },
		{ type: 'switch', key: 'times', label: 'Include times' },
	]),
})
