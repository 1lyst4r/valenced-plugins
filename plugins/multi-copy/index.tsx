// Imports
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { ReactNativeSafeAreaContext } from '@valenced/externals/react-native-safe-area-context'
import { after } from '@valenced/patcher'
import { useEffect, useReducer } from 'react'
import { BackHandler, Keyboard, processColor, View } from 'react-native'
import type { Message } from '../shared/stores'
import type { SharedApi } from '../shared'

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
let lib: SharedApi
const defaults: Settings = { names: true, times: false, recent: [] }
const TOASTS = 'modules/toast/native/AppToastContainer.tsx'
const COLOR = '#5865f2'
const ABOVE = 72
const listeners = new Set<() => void>()
let selection: Selection | undefined
let back: { remove(): void } | undefined
let keyboard = 0

// Functions
const order = (a: Message, b: Message) => lib.stores.byId(a.id, b.id)

function format(messages: Message[], settings: Settings, guildId?: string | null) {
	return [...messages]
		.sort(order)
		.map(message => {
			const prefix = [
				settings.times && `[${new Date(message.timestamp as string).toLocaleString()}]`,
				settings.names && `${lib.text.nameOf(message.author.id, guildId, message.author)}:`,
			]
				.filter(Boolean)
				.join(' ')
			const text = lib.text.textOf(message, guildId) || '(no text)'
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
	for (const id of picked.keys()) lib.rows.rerender(channelId, id)
	refresh()
}

function enter(message: Message, channelId: string) {
	exit()
	selection = { channelId, picked: new Map([[message.id, message]]) }
	back = BackHandler.addEventListener('hardwareBackPress', () => {
		exit()
		return true
	})
	lib.rows.rerender(channelId, message.id)
	refresh()
	lib.ui.toast('Tap more messages to add them', 'CopyIcon')
}

function toggle(messageId: string) {
	if (!selection) return
	const { channelId, picked } = selection
	if (!picked.delete(messageId)) {
		const message: Message | undefined = lib.stores.MessageStore().getMessage(channelId, messageId)
		if (!message) return
		picked.set(messageId, message)
	}
	lib.rows.rerender(channelId, messageId)
	refresh()
}

async function forward(messages: Message[], channelId: string) {
	const actions = lib.modules.findByProps<ForwardActions>('sendForward', 'sendForwards')
	if (!actions) return lib.ui.toast('Forwarding is not available')

	let sent = 0
	for (const message of [...messages].sort(order)) {
		try {
			await actions.sendForward(message, channelId)
			sent++
		} catch {}
	}

	const failed = messages.length - sent
	lib.ui.toast(
		failed
			? `Forwarded ${sent}, ${failed} could not be sent`
			: `Forwarded ${sent === 1 ? '1 message' : `${sent} messages`} to ${lib.stores.channelName(channelId)}`,
	)
}

function copyPicked(settings: Settings) {
	if (!selection?.picked.size) return lib.ui.toast('Tap a message first')
	const { channelId, picked } = selection
	const count = picked.size
	lib.ui.copy(
		format([...picked.values()], settings, lib.stores.ChannelStore().getChannel(channelId)?.guild_id),
		count === 1 ? '1 message copied' : `${count} messages copied`,
	)
	exit()
}

function forwardPicked(settings: Settings) {
	if (!selection?.picked.size) return lib.ui.toast('Tap a message first')
	const messages = [...selection.picked.values()]
	lib.ui.choose(
		'multi-forward',
		'Forward to',
		lib.destinations.destinations(selection.channelId, settings.recent).map(id => ({
			label: lib.destinations.labelFor(id),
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
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		const settings = () => lib.settings.read(jsonStorage, defaults)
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
			lib.destinations.trackRecent(jsonStorage, defaults),
			lib.dmrow.onModule(TOASTS, (module: any) => {
				if (typeof module?.default === 'function') cleanup(after(module, 'default', host))
				else if (typeof module?.default?.type === 'function') cleanup(after(module.default, 'type', host))
			}),
			onFluxEventDispatched<{ channelId?: string }>('CHANNEL_SELECT', payload => {
				if (selection && payload.channelId !== selection.channelId) exit()
				return payload
			}),
			lib.taps.onMessageTap(toggle),
			lib.rows.onMessageRow(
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
			lib.sheet.addMessageActions(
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
	SettingsComponent: props => props.api.shared.settings.settingsPage(defaults, [
		{ type: 'note', text: 'Hold a message and tap Multi Copy, then tap the others you want in the chat.' },
		{ type: 'switch', key: 'names', label: 'Include names' },
		{ type: 'switch', key: 'times', label: 'Include times' },
	])(props),
})
