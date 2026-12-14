// Imports
import { AlertActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { destinations, labelFor, trackRecent } from '../../shared/destinations'
import { findByProps } from '../../shared/modules'
import { read, settingsPage } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { byId, channelName, MessageStore } from '../../shared/stores'
import { nameOf, textOf } from '../../shared/text'
import { choose, copy, toast } from '../../shared/ui'
import type { Channel, Message } from '../../shared/stores'

// Types
interface Settings {
	names: boolean
	times: boolean
	recent: string[]
}

interface ForwardActions {
	sendForward(message: Message, channelId: string): Promise<unknown>
}

// Variables
const defaults: Settings = { names: true, times: false, recent: [] }
const STEP = 25
const PREVIEW = 80

// Functions
const order = (a: Message, b: Message) => byId(a.id, b.id)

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
			const text = textOf(message, guildId) || '(no text)'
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
						subLabel={(textOf(message, channel.guild_id) || '(no text)').replace(/\s+/g, ' ').slice(0, PREVIEW)}
						checked={picked.has(message.id)}
						onPress={() => toggle(message)}
					/>
				))}
				{at + later < all.length && <TableRow key="later" label="Show later" onPress={() => setLater(count => count + STEP)} />}
			</TableRowGroup>
		</ScrollView>
	)
}

async function forward(messages: Message[], channelId: string) {
	const actions = findByProps<ForwardActions>('sendForward', 'sendForwards')
	if (!actions) return toast('Forwarding is not available')

	let sent = 0
	for (const message of [...messages].sort(order)) {
		try {
			await actions.sendForward(message, channelId)
			sent++
		} catch {}
	}

	const failed = messages.length - sent
	toast(
		failed
			? `Forwarded ${sent}, ${failed} could not be sent`
			: `Forwarded ${sent === 1 ? '1 message' : `${sent} messages`} to ${channelName(channelId)}`,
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
					<AlertActionButton
						text="Forward"
						variant="secondary"
						onPress={() => {
							if (!picked.size) return toast('No messages ticked')
							const messages = [...picked.values()]
							setTimeout(
								() =>
									choose(
										'multi-forward',
										'Forward to',
										destinations(channel.id, settings().recent).map(id => ({
											label: labelFor(id),
											onPress: () => void forward(messages, id),
										})),
									),
								300,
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
			trackRecent(jsonStorage, defaults),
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
