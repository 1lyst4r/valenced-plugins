// Imports
import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Dispatcher } from '@valenced/discord/common/flux'
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Image, PanResponder, ScrollView, View } from 'react-native'
import { messageActions, openChannel, rest } from '../../shared/modules'
import { read, settingsPage } from '../../shared/settings'
import {
	byId,
	ChannelStore,
	DM,
	GROUP_DM,
	GuildStore,
	RelationshipStore,
	storeNamed,
	UserStore,
} from '../../shared/stores'
import type { Channel } from '../../shared/stores'
import { nameOf, textOf } from '../../shared/text'
import { toast } from '../../shared/ui'
import { addToYouBar, useBarHeight, useStores } from '../../shared/youbar'
import type { JsonStorage } from '@valenced/json-storage'
import type { ComponentProps, ComponentType, ReactNode } from 'react'

// Types
interface Settings {
	pings: boolean
}

interface Chat {
	channelId: string
	guildId?: string | null
	dm: boolean
	last: string
}

interface Loaded {
	messages: any[]
	earlier: number
	more: boolean
	ping?: string
}

interface Session {
	chats: Chat[]
	at: number
	draft: string
	sending: boolean
	moving: boolean
	closed: boolean
	step?: { chat: Chat; read: boolean; upTo: string }
	read: number
	replied: number
	kept: number
	loaded: Map<string, Loaded | 'loading' | 'failed'>
	mentions?: Promise<any[]>
	x: Animated.Value
	update(): void
}

// Variables
const defaults: Settings = { pings: true }
const STORES = ['ReadStateStore', 'UserGuildSettingsStore', 'PrivateChannelSortStore']
const FETCH = 30
const AROUND = 7
const SHOWN = 6
const RECENT = 4
const DRAG = 12
const THRESHOLD = 90
const OFF = 500
const FADE = 180
const GAP = 8
const SEND = 2048
const SEND_IN_THREAD = 274877906944
const CALL = 3
const DISCORD_EPOCH = 1420070400000
const MAX_AGE = 14 * 24 * 60 * 60 * 1000
const AnimatedView = Animated.View

// Functions
function pingedChannels(state: any): Iterable<string> {
	if (state.getMentionChannelIds) return state.getMentionChannelIds()
	const counts = storeNamed('GuildReadStateStore')
	return Object.keys(GuildStore().getGuilds())
		.filter(guildId => counts?.getMentionCount?.(guildId) !== 0)
		.flatMap(guildId => {
			const channels = storeNamed('GuildChannelStore')?.getChannels?.(guildId)
			return [...(channels?.SELECTABLE ?? []), ...(channels?.VOCAL ?? [])].map(entry => entry.channel.id as string)
		})
}

function unreadChats(pings: boolean) {
	const state = storeNamed('ReadStateStore')
	if (!state) return []
	const settings = storeNamed('UserGuildSettingsStore')
	const dms: string[] = storeNamed('PrivateChannelSortStore')?.getPrivateChannelIds?.() ?? []
	const chats: Chat[] = []

	for (const channelId of new Set([...dms, ...(pings ? pingedChannels(state) : [])])) {
		const channel = ChannelStore().getChannel(channelId)
		if (!channel) continue
		const dm = channel.type === DM || channel.type === GROUP_DM
		const mentions: number = state.getMentionCount?.(channelId) ?? 0

		if (dm) {
			if (!mentions && !(state.hasUnread?.(channelId) && !settings?.isChannelMuted?.(null, channelId))) continue
			const other = channel.type === DM ? (channel.recipients?.[0] ?? '') : ''
			const user = UserStore().getUser(other) as { bot?: boolean; system?: boolean } | undefined
			if (user?.bot || user?.system) continue
			if (RelationshipStore().isBlocked(other) || (RelationshipStore() as any).isIgnored?.(other)) continue
		} else if (!pings || !channel.guild_id || !mentions) continue

		const last: string = state.lastMessageId?.(channelId) ?? (channel as any).lastMessageId ?? '0'
		if (Date.now() - (Number(BigInt(last) >> BigInt(22)) + DISCORD_EPOCH) > MAX_AGE) continue
		chats.push({ channelId, guildId: channel.guild_id, dm, last })
	}

	return chats.sort((a, b) => Number(b.dm) - Number(a.dm) || byId(b.last, a.last))
}

async function findPing(session: Session, chat: Chat, acked?: string) {
	session.mentions ??= rest<any[]>('get', {
		url: '/users/@me/mentions',
		query: { limit: 50, roles: 'true', everyone: 'true' },
	}).then(
		response => response.body ?? [],
		() => [],
	)
	const mentions = await session.mentions
	return mentions.find(message => message.channel_id === chat.channelId && (!acked || byId(message.id, acked) > 0))
		?.id as string | undefined
}

async function load(session: Session, chat: Chat): Promise<Loaded> {
	const acked: string | undefined = storeNamed('ReadStateStore')?.ackMessageId?.(chat.channelId) ?? undefined
	const ping = chat.dm ? undefined : await findPing(session, chat, acked)
	const { body } = await rest<any[]>('get', {
		url: `/channels/${chat.channelId}/messages`,
		query: ping ? { around: ping, limit: AROUND } : { limit: FETCH },
	})
	const all = [...(body ?? [])]
		.filter(message => !RelationshipStore().isBlocked(message.author?.id))
		.sort((a, b) => byId(a.id, b.id))
	if (ping) return { messages: all, earlier: 0, more: false, ping }

	const unread = acked ? all.filter(message => byId(message.id, acked) > 0) : []
	const shown = unread.length ? unread : all.slice(-RECENT)
	return {
		messages: shown.slice(-SHOWN),
		earlier: Math.max(0, unread.length - SHOWN),
		more: unread.length === FETCH,
	}
}

function ensure(session: Session, chat?: Chat) {
	if (!chat || session.loaded.has(chat.channelId)) return
	session.loaded.set(chat.channelId, 'loading')
	load(session, chat)
		.then(
			loaded => session.loaded.set(chat.channelId, loaded),
			() => session.loaded.set(chat.channelId, 'failed'),
		)
		.then(() => session.update())
}

function loadedFor(session: Session, chat: Chat) {
	const loaded = session.loaded.get(chat.channelId)
	return typeof loaded === 'object' ? loaded : undefined
}

function newest(session: Session, chat: Chat) {
	return (loadedFor(session, chat)?.messages ?? []).reduce<string>(
		(last, message) => (byId(message.id, last) > 0 ? message.id : last),
		chat.last,
	)
}

function markRead(channelId: string, messageId: string) {
	Dispatcher.dispatch({
		type: 'BULK_ACK',
		context: 'APP',
		channels: [{ channelId, messageId, readStateType: 0 }],
	} as never)
}

function flush(session: Session) {
	const { step } = session
	session.step = undefined
	if (step?.read) markRead(step.chat.channelId, step.upTo)
}

function show(session: Session, at: number) {
	session.at = at
	session.draft = ''
	session.x = new Animated.Value(0)
}

function spring(session: Session) {
	Animated.spring(session.x, { toValue: 0, useNativeDriver: true }).start()
}

function isWaiting(session: Session, chat: Chat) {
	return !loadedFor(session, chat) && session.loaded.get(chat.channelId) !== 'failed'
}

function swipe(session: Session, side: 1 | -1) {
	const chat = session.chats[session.at]
	if (!chat || session.moving) return
	if (session.sending) return spring(session)
	const read = side > 0
	if (read && isWaiting(session, chat)) return spring(session)

	session.moving = true
	Animated.timing(session.x, { toValue: side * OFF, duration: FADE, useNativeDriver: true }).start()
	setTimeout(() => {
		flush(session)
		session.step = { chat, read, upTo: newest(session, chat) }
		if (read) session.read++
		else session.kept++
		if (session.closed) flush(session)
		session.moving = false
		show(session, session.at + 1)
		session.update()
	}, FADE)
}

function undo(session: Session) {
	const { step } = session
	if (!step || session.moving || session.sending) return
	if (step.read) session.read--
	else session.kept--
	session.step = undefined
	show(session, session.at - 1)
	session.update()
}

async function send(chat: Chat, content: string, ping?: string) {
	const actions = messageActions()
	if (!actions) return false

	let failed = false
	const stop = onFluxEventDispatched('MESSAGE_SEND_FAILED' as never, (event: any) => {
		if (event.channelId === chat.channelId) failed = true
		return event
	})
	try {
		await actions.sendMessage(
			chat.channelId,
			{ content, tts: false, invalidEmojis: [], validNonShortcutEmojis: [] },
			undefined,
			ping ? { messageReference: { guild_id: chat.guildId, channel_id: chat.channelId, message_id: ping } } : {},
		)
	} catch {
		failed = true
	}
	stop()
	return !failed
}

async function reply(session: Session) {
	const chat = session.chats[session.at]
	const content = session.draft.trim()
	if (!chat || !content || session.moving || session.sending) return
	session.sending = true
	session.update()
	const sent = await send(chat, content, loadedFor(session, chat)?.ping)
	session.sending = false
	if (!sent) {
		session.update()
		return toast('Could not send your reply')
	}

	flush(session)
	markRead(chat.channelId, newest(session, chat))
	session.replied++
	show(session, session.at + 1)
	session.update()
}

function jump(session: Session, chat: Chat) {
	flush(session)
	ActionSheetActionCreators.hideActionSheet()
	openChannel(chat.channelId, chat.guildId, loadedFor(session, chat)?.ping)
}

function describe(chat: Chat) {
	const channel = ChannelStore().getChannel(chat.channelId) as (Channel & { icon?: string | null }) | undefined
	if (chat.guildId) {
		const guild = GuildStore().getGuild(chat.guildId) as any
		const name: string = guild?.name ?? 'Server'
		return {
			title: `#${channel?.name ?? 'unknown'}`,
			subtitle: name,
			icon: guild?.getIconURL?.(96) as string | undefined,
			letters: name.split(/\s+/).map(word => word[0]).join('').slice(0, 3),
		}
	}

	const recipients = channel?.recipients ?? []
	const names = recipients.map(id => nameOf(id)).join(', ')
	const avatar = (UserStore().getUser(recipients[0]!) as any)?.getAvatarURL?.(undefined, 96) as string | undefined
	if (channel?.type === GROUP_DM) {
		const title = channel.name || names
		return {
			title,
			subtitle: 'Group',
			icon: channel.icon ? `https://cdn.discordapp.com/channel-icons/${channel.id}/${channel.icon}.png?size=96` : avatar,
			letters: title.slice(0, 2),
		}
	}
	return { title: names, subtitle: 'Direct message', icon: avatar, letters: names.slice(0, 2) }
}

function canReply(chat: Chat) {
	if (!chat.guildId) return true
	const channel = ChannelStore().getChannel(chat.channelId) as any
	const permission = BigInt(channel?.isThread?.() ? SEND_IN_THREAD : SEND)
	return storeNamed('PermissionStore')?.can?.(permission, channel) !== false
}

const isImage = (file: { filename: string; content_type?: string }) =>
	!!file.content_type?.startsWith('image/') && !file.filename.startsWith('SPOILER_')

function Messages({ loaded, chat }: { loaded: Loaded; chat: Chat }) {
	const { Text } = Design
	const scroll = useRef<ScrollView>(null)

	return (
		<ScrollView
			ref={scroll}
			nestedScrollEnabled
			style={{ maxHeight: 260, marginTop: 4 }}
			onContentSizeChange={() => !loaded.ping && scroll.current?.scrollToEnd({ animated: false })}
		>
			{loaded.earlier > 0 && (
				<Text variant="text-xs/medium" color="text-muted">
					{`${loaded.earlier}${loaded.more ? '+' : ''} earlier unread`}
				</Text>
			)}
			{loaded.messages.map((message, index) => {
				const files: any[] = message.attachments ?? []
				const author = message.author
				const images = RelationshipStore().isFriend(author?.id) ? files.filter(isImage) : []
				const written = textOf({ ...message, attachments: files.filter(file => !images.includes(file)) }, chat.guildId)
					.replace(/\|\|[\s\S]+?\|\|/g, '(spoiler)')
				const text = written || (message.type === CALL ? 'Started a call' : images.length ? '' : '(no text)')

				return (
					<View
						key={message.id}
						style={[
							{ marginTop: 6 },
							message.id === loaded.ping && { borderLeftWidth: 3, borderLeftColor: '#5865f2', paddingLeft: 8 },
						]}
					>
						{loaded.messages[index - 1]?.author?.id !== author?.id && (
							<Text variant="text-xs/semibold" color="text-muted">
								{nameOf(author?.id, chat.guildId, author)}
							</Text>
						)}
						{!!text && (
							<Text variant="text-md/normal" numberOfLines={6}>
								{text}
							</Text>
						)}
						{images.slice(0, 2).map(image => (
							<Image
								key={image.id}
								source={{ uri: image.proxy_url ?? image.url }}
								resizeMode="contain"
								style={{ height: 140, borderRadius: 8, marginTop: 4 }}
							/>
						))}
					</View>
				)
			})}
		</ScrollView>
	)
}

function Card({ session, chat }: { session: Session; chat: Chat }) {
	const { Card: Surface, Text, Button } = Design
	const loaded = session.loaded.get(chat.channelId)
	const { title, subtitle, icon, letters } = describe(chat)
	const pan = useRef(
		PanResponder.create({
			onMoveShouldSetPanResponderCapture: (_, gesture) =>
				Math.abs(gesture.dx) > DRAG && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
			onPanResponderMove: (_, gesture) => session.x.setValue(gesture.dx),
			onPanResponderRelease: (_, gesture) => {
				if (Math.abs(gesture.dx) > THRESHOLD) swipe(session, gesture.dx > 0 ? 1 : -1)
				else spring(session)
			},
			onPanResponderTerminate: () => spring(session),
			onPanResponderTerminationRequest: () => false,
		}),
	).current

	const rotate = session.x.interpolate({ inputRange: [-OFF, OFF], outputRange: ['-10deg', '10deg'] })
	const stamp = (side: 1 | -1, text: string) => (
		<AnimatedView
			pointerEvents="none"
			style={{
				position: 'absolute',
				top: 12,
				right: 12,
				opacity: session.x.interpolate({
					inputRange: side > 0 ? [0, THRESHOLD] : [-THRESHOLD, 0],
					outputRange: side > 0 ? [0, 1] : [1, 0],
					extrapolate: 'clamp',
				}),
			}}
		>
			<Text variant="text-md/bold" color="text-brand">
				{text}
			</Text>
		</AnimatedView>
	)

	return (
		<AnimatedView {...pan.panHandlers} style={{ transform: [{ translateX: session.x }, { rotate }] }}>
			<Surface>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
					{icon ? (
						<Image source={{ uri: icon }} style={{ width: 40, height: 40, borderRadius: 20 }} />
					) : (
						<View
							style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#4e5058' }}
						>
							<Text variant="text-md/semibold" style={{ color: '#ffffff' }}>
								{letters}
							</Text>
						</View>
					)}
					<View style={{ flex: 1 }}>
						<Text variant="text-md/semibold" numberOfLines={1}>
							{title}
						</Text>
						<Text variant="text-xs/medium" color="text-muted" numberOfLines={1}>
							{subtitle}
						</Text>
					</View>
				</View>
				{typeof loaded === 'object' ? (
					<Messages loaded={loaded} chat={chat} />
				) : loaded === 'failed' ? (
					<View style={{ gap: 8, marginTop: 8 }}>
						<Text variant="text-sm/normal">Could not load these messages.</Text>
						<Button
							size="sm"
							variant="secondary"
							text="Try again"
							onPress={() => {
								session.loaded.delete(chat.channelId)
								ensure(session, chat)
								session.update()
							}}
						/>
					</View>
				) : (
					<ActivityIndicator style={{ marginVertical: 24 }} />
				)}
			</Surface>
			{stamp(1, 'Read')}
			{stamp(-1, 'Keep')}
		</AnimatedView>
	)
}

function Stack({ session }: { session: Session }) {
	const { ActionSheet, Button, Text, TextInput } = Design
	const [, setTick] = useState(0)
	session.update = () => setTick(tick => tick + 1)
	const chat = session.chats[session.at]

	useEffect(() => {
		ensure(session, chat)
		ensure(session, session.chats[session.at + 1])
	}, [chat?.channelId])
	useEffect(
		() => () => {
			session.closed = true
			flush(session)
		},
		[],
	)

	const back = session.step && <Button size="sm" variant="secondary" text="Undo" onPress={() => undo(session)} />

	if (!chat) {
		const summary = [
			session.read && `${session.read} marked read`,
			session.replied && `${session.replied} replied`,
			session.kept && `${session.kept} kept unread`,
		]
			.filter(Boolean)
			.join(' · ')

		return (
			<ActionSheet>
				<View style={{ padding: 24, gap: 12, alignItems: 'center' }}>
					<Text variant="heading-lg/bold">All caught up</Text>
					<Text variant="text-sm/normal" color="text-muted">
						{summary}
					</Text>
					{back}
					<Button size="md" variant="primary" text="Done" onPress={() => ActionSheetActionCreators.hideActionSheet()} />
				</View>
			</ActionSheet>
		)
	}

	return (
		<ActionSheet startExpanded>
			<View style={{ padding: 16, gap: 12 }}>
				<View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 }}>
					<Text variant="heading-lg/bold">Catch Up</Text>
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
						<Text variant="text-sm/medium" color="text-muted">
							{`${session.chats.length - session.at} left`}
						</Text>
						{back}
					</View>
				</View>
				<Card key={chat.channelId} session={session} chat={chat} />
				{canReply(chat) && (
					<View key={`reply-${chat.channelId}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
						<View style={{ flex: 1 }}>
							<TextInput
								placeholder="Reply"
								defaultValue={session.draft}
								onChange={(draft: string) => {
									session.draft = draft
									session.update()
								}}
							/>
						</View>
						<Button
							size="md"
							variant="primary"
							text="Send"
							loading={session.sending}
							disabled={session.sending || !session.draft.trim()}
							onPress={() => reply(session)}
						/>
					</View>
				)}
				<View style={{ flexDirection: 'row', gap: 8 }}>
					<View style={{ flex: 1 }}>
						<Button size="md" variant="secondary" text="Keep unread" onPress={() => swipe(session, -1)} />
					</View>
					<Button size="md" variant="secondary" text="Open" onPress={() => jump(session, chat)} />
					<View style={{ flex: 1 }}>
						<Button
							size="md"
							variant="secondary"
							text="Mark read"
							disabled={isWaiting(session, chat)}
							onPress={() => swipe(session, 1)}
						/>
					</View>
				</View>
				<Text variant="text-xs/medium" color="text-muted" style={{ textAlign: 'center' }}>
					Swipe right to mark read, left to keep it unread
				</Text>
			</View>
		</ActionSheet>
	)
}

function open(pings: boolean) {
	const chats = unreadChats(pings)
	if (!chats.length) return toast("You're all caught up", 'CheckmarkLargeIcon')

	const session: Session = {
		chats,
		at: 0,
		draft: '',
		sending: false,
		moving: false,
		closed: false,
		read: 0,
		replied: 0,
		kept: 0,
		loaded: new Map(),
		x: new Animated.Value(0),
		update() {},
	}
	const sheets = ActionSheetActionCreators as unknown as {
		openLazy(sheet: Promise<{ default: typeof Stack }>, key: string, props: { session: Session }): void
	}
	sheets.openLazy(Promise.resolve({ default: Stack }), 'catch-up', { session })
}

function Floating({ storage }: { storage: JsonStorage<Settings> }) {
	const { Button, Text } = Design
	const IconButton = Design.IconButton as ComponentType<
		Omit<ComponentProps<typeof Design.IconButton>, 'icon'> & { icon: ReactNode }
	>
	storage.use()
	useStores(STORES)
	const height = useBarHeight()
	const { pings } = read(storage, defaults)
	const count = unreadChats(pings).length
	if (!count) return null

	const Icon = lookupGeneratedIconComponent('InboxIcon' as never) as ComponentType<any> | undefined
	const label = `Catch Up, ${count} unread`

	return (
		<View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: height + GAP, alignItems: 'center' }}>
			<View>
				{Icon ? (
					<IconButton size="lg" variant="secondary" icon={<Icon size="md" />} accessibilityLabel={label} onPress={() => open(pings)} />
				) : (
					<Button size="lg" variant="secondary" text="Catch Up" accessibilityLabel={label} onPress={() => open(pings)} />
				)}
				<View
					pointerEvents="none"
					style={{
						position: 'absolute',
						top: -4,
						right: -4,
						minWidth: 20,
						height: 20,
						borderRadius: 10,
						paddingHorizontal: 4,
						alignItems: 'center',
						justifyContent: 'center',
						backgroundColor: '#da373c',
					}}
				>
					<Text variant="text-xs/bold" style={{ color: '#ffffff' }}>
						{count > 99 ? '99+' : count}
					</Text>
				</View>
			</View>
		</View>
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage }) {
		cleanup(addToYouBar('catch-up', <Floating key="catch-up" storage={jsonStorage} />))
	},
	SettingsComponent: settingsPage(
		defaults,
		[
			{
				type: 'note',
				text: 'A button shows above the bottom bar when something from the last two weeks is unread. Tap it, then swipe a chat right to mark it read or left to keep it unread.',
			},
			{ type: 'switch', key: 'pings', label: 'Include server pings' },
		],
		({ values }) => {
			const { Button } = Design
			return <Button size="md" variant="primary" text="Open Catch Up" onPress={() => open(values.pings)} />
		},
	),
})
