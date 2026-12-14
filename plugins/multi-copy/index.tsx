// Imports
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { ReactNativeSafeAreaContext } from '@valenced/externals/react-native-safe-area-context'
import { after } from '@valenced/patcher'
import { useEffect, useReducer } from 'react'
import { BackHandler, Keyboard, processColor, View } from 'react-native'
import { destinations, labelFor, trackRecent } from '../../shared/destinations'
import { onModule } from '../../shared/dmrow'
import { findByProps } from '../../shared/modules'
import { onMessageRow, rerender } from '../../shared/rows'
import { read, settingsPage } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { byId, channelName, ChannelStore, MessageStore } from '../../shared/stores'
import { onMessageTap } from '../../shared/taps'
import { nameOf, textOf } from '../../shared/text'
import { choose, copy, toast } from '../../shared/ui'
import type { Message } from '../../shared/stores'

// Types
interface Settings {
	names: boolean
	times: boolean
	recent: string[]
}

interface ForwardActions {
	sendForward(message: Message, channelId: string): Promise<unknown>
}

interface Selection {
	channelId: string
	picked: Map<string, Message>
}

// Variables
const defaults: Settings = { names: true, times: false, recent: [] }
const TOASTS = 'modules/toast/native/AppToastContainer.tsx'
const COLOR = '#5865f2'
const ABOVE = 72
const listeners = new Set<() => void>()
let selection: Selection | undefined
let back: { remove(): void } | undefined
let keyboard = 0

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

function refresh() {
	for (const listener of listeners) listener()
}

function exit() {
	if (!selection) return
	const { channelId, picked } = selection
	selection = undefined
	back?.remove()
	back = undefined
	for (const id of picked.keys()) rerender(channelId, id)
	refresh()
}

function enter(message: Message, channelId: string) {
	exit()
	selection = { channelId, picked: new Map([[message.id, message]]) }
	back = BackHandler.addEventListener('hardwareBackPress', () => {
		exit()
		return true
	})
	rerender(channelId, message.id)
	refresh()
	toast('Tap more messages to add them', 'CopyIcon')
}

function toggle(messageId: string) {
	if (!selection) return
	const { channelId, picked } = selection
	if (!picked.delete(messageId)) {
		const message: Message | undefined = MessageStore().getMessage(channelId, messageId)
		if (!message) return
		picked.set(messageId, message)
	}
	rerender(channelId, messageId)
	refresh()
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

function copyPicked(settings: Settings) {
	if (!selection?.picked.size) return toast('Tap a message first')
	const { channelId, picked } = selection
	const count = picked.size
	copy(
		format([...picked.values()], settings, ChannelStore().getChannel(channelId)?.guild_id),
		count === 1 ? '1 message copied' : `${count} messages copied`,
	)
	exit()
}

function forwardPicked(settings: Settings) {
	if (!selection?.picked.size) return toast('Tap a message first')
	const messages = [...selection.picked.values()]
	choose(
		'multi-forward',
		'Forward to',
		destinations(selection.channelId, settings.recent).map(id => ({
			label: labelFor(id),
			onPress() {
				exit()
				void forward(messages, id)
			},
		})),
	)
}

function Bar({ settings }: { settings: () => Settings }) {
	const { Button } = Design
	const insets = ReactNativeSafeAreaContext.useSafeAreaInsets()
	const [, update] = useReducer((count: number) => count + 1, 0)

	useEffect(() => {
		listeners.add(update)
		return () => {
			listeners.delete(update)
		}
	}, [])

	if (!selection) return null

	return (
		<View
			pointerEvents="box-none"
			style={{
				position: 'absolute',
				left: 12,
				right: 12,
				bottom: (keyboard || insets.bottom) + ABOVE,
				flexDirection: 'row',
				gap: 8,
			}}
		>
			<Button size="md" variant="secondary" text="✕" accessibilityLabel="Cancel selection" onPress={exit} />
			<Button size="md" variant="secondary" text="Forward" onPress={() => forwardPicked(settings())} />
			<View style={{ flex: 1 }}>
				<Button size="md" variant="primary" text="Copy" onPress={() => copyPicked(settings())} />
			</View>
		</View>
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		const settings = () => read(jsonStorage, defaults)
		const host = (rendered: unknown) => (
			<>
				{rendered}
				<Bar settings={settings} />
			</>
		)
		const shown = Keyboard.addListener('keyboardDidShow', event => {
			keyboard = event.endCoordinates.height
			refresh()
		})
		const hidden = Keyboard.addListener('keyboardDidHide', () => {
			keyboard = 0
			refresh()
		})

		cleanup(
			exit,
			() => shown.remove(),
			() => hidden.remove(),
			trackRecent(jsonStorage, defaults),
			onModule(TOASTS, (module: any) => {
				if (typeof module?.default === 'function') cleanup(after(module, 'default', host))
				else if (typeof module?.default?.type === 'function') cleanup(after(module.default, 'type', host))
			}),
			onFluxEventDispatched<{ channelId?: string }>('CHANNEL_SELECT', payload => {
				if (selection && payload.channelId !== selection.channelId) exit()
				return payload
			}),
			onMessageTap(toggle),
			onMessageRow(
				(message, record, row) => {
					if (selection?.picked.has(record.id))
						row.backgroundHighlight = {
							backgroundColor: processColor(`${COLOR}33`) as number,
							gutterColor: processColor(COLOR) as number,
						}
					return message
				},
				error => plugin.reportError(error),
			),
			addMessageActions(
				({ message, channel }) => [
					{
						label: 'Multi Copy',
						icon: 'CopyIcon',
						onPress: () => enter(message, channel.id),
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'note', text: 'Hold a message and tap Multi Copy, then tap the others you want in the chat.' },
		{ type: 'switch', key: 'names', label: 'Include names' },
		{ type: 'switch', key: 'times', label: 'Include times' },
	]),
})
