// Imports
import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Dispatcher } from '@valenced/discord/common/flux'
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Image, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import type { JsonStorage } from '@valenced/json-storage'
import type { ComponentProps, ComponentType, ReactNode } from 'react'
import type { Channel } from '../shared/stores'
import type { SharedApi } from '../shared'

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

interface Markup {
	parse(content: string, inline: boolean, state: { channelId: string; allowLinks: boolean }): ReactNode
}

interface Media {
	uri: string
	ratio: number
	video?: boolean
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
let lib: SharedApi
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
const SECTION = 9
const TEXT_DISPLAY = 10
const THUMBNAIL = 11
const GALLERY = 12
const MEDIA_HEIGHT = 200
const MEDIA_SHOWN = 4
const DISCORD_EPOCH = 1420070400000
const MAX_AGE = 14 * 24 * 60 * 60 * 1000
const AnimatedView = Animated.View

// Functions
function pingedChannels(state: any): Iterable<string> {
	if (state.getMentionChannelIds) return state.getMentionChannelIds()
	const counts = lib.stores.storeNamed('GuildReadStateStore')
	return Object.keys(lib.stores.GuildStore().getGuilds())
		.filter(guildId => counts?.getMentionCount?.(guildId) !== 0)
		.flatMap(guildId => {
			const channels = lib.stores.storeNamed('GuildChannelStore')?.getChannels?.(guildId)
			return [...(channels?.SELECTABLE ?? []), ...(channels?.VOCAL ?? [])].map(entry => entry.channel.id as string)
		})
}

function unreadChats(pings: boolean) {
	const state = lib.stores.storeNamed('ReadStateStore')
	if (!state) return []
	const settings = lib.stores.storeNamed('UserGuildSettingsStore')
	const dms: string[] = lib.stores.storeNamed('PrivateChannelSortStore')?.getPrivateChannelIds?.() ?? []
	const chats: Chat[] = []

	for (const channelId of new Set([...dms, ...(pings ? pingedChannels(state) : [])])) {
		const channel = lib.stores.ChannelStore().getChannel(channelId)
		if (!channel) continue
		const dm = channel.type === lib.stores.DM || channel.type === lib.stores.GROUP_DM
		const mentions: number = state.getMentionCount?.(channelId) ?? 0

		if (dm) {
			if (!mentions && !(state.hasUnread?.(channelId) && !settings?.isChannelMuted?.(null, channelId))) continue
			const other = channel.type === lib.stores.DM ? (channel.recipients?.[0] ?? '') : ''
			const user = lib.stores.UserStore().getUser(other) as { bot?: boolean; system?: boolean } | undefined
			if (user?.bot || user?.system) continue
			if (lib.stores.RelationshipStore().isBlocked(other) || (lib.stores.RelationshipStore() as any).isIgnored?.(other)) continue
		} else if (!pings || !channel.guild_id || !mentions) continue

		const last: string = state.lastMessageId?.(channelId) ?? (channel as any).lastMessageId ?? '0'
		if (Date.now() - (Number(BigInt(last) >> BigInt(22)) + DISCORD_EPOCH) > MAX_AGE) continue
		chats.push({ channelId, guildId: channel.guild_id, dm, last })
	}

	return chats.sort((a, b) => Number(b.dm) - Number(a.dm) || lib.stores.byId(b.last, a.last))
}

async function findPing(session: Session, chat: Chat, acked?: string) {
	session.mentions ??= lib.modules.rest<any[]>('get', {
		url: '/users/@me/mentions',
		query: { limit: 50, roles: 'true', everyone: 'true' },
	}).then(
		response => response.body ?? [],
		() => [],
	)
	const mentions = await session.mentions
	return mentions.find(message => message.channel_id === chat.channelId && (!acked || lib.stores.byId(message.id, acked) > 0))
		?.id as string | undefined
}

async function load(session: Session, chat: Chat): Promise<Loaded> {
	const acked: string | undefined = lib.stores.storeNamed('ReadStateStore')?.ackMessageId?.(chat.channelId) ?? undefined
	const ping = chat.dm ? undefined : await findPing(session, chat, acked)
	const { body } = await lib.modules.rest<any[]>('get', {
		url: `/channels/${chat.channelId}/messages`,
		query: ping ? { around: ping, limit: AROUND } : { limit: FETCH },
	})
	const all = [...(body ?? [])]
		.filter(message => !lib.stores.RelationshipStore().isBlocked(message.author?.id))
		.sort((a, b) => lib.stores.byId(a.id, b.id))
	if (ping) return { messages: all, earlier: 0, more: false, ping }

	const unread = acked ? all.filter(message => lib.stores.byId(message.id, acked) > 0) : []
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
		(last, message) => (lib.stores.byId(message.id, last) > 0 ? message.id : last),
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
	const actions = lib.modules.messageActions()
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
		return lib.ui.toast('Could not send your reply')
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
	lib.modules.openChannel(chat.channelId, chat.guildId, loadedFor(session, chat)?.ping)
}

function describe(chat: Chat) {
	const channel = lib.stores.ChannelStore().getChannel(chat.channelId) as (Channel & { icon?: string | null }) | undefined
	if (chat.guildId) {
		const guild = lib.stores.GuildStore().getGuild(chat.guildId) as any
		const name: string = guild?.name ?? 'Server'
		return {
			title: `#${channel?.name ?? 'unknown'}`,
			subtitle: name,
			icon: guild?.icon
				? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=96`
				: (guild?.getIconURL?.(96) as string | undefined),
			letters: name.split(/\s+/).map(word => word[0]).join('').slice(0, 3),
		}
	}

	const recipients = channel?.recipients ?? []
	const names = recipients.map(id => lib.text.nameOf(id)).join(', ')
	const avatar = (lib.stores.UserStore().getUser(recipients[0]!) as any)?.getAvatarURL?.(undefined, 96) as string | undefined
	if (channel?.type === lib.stores.GROUP_DM) {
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
	const channel = lib.stores.ChannelStore().getChannel(chat.channelId) as any
	const permission = BigInt(channel?.isThread?.() ? SEND_IN_THREAD : SEND)
	return lib.stores.storeNamed('PermissionStore')?.can?.(permission, channel) !== false
}

function Message({
	message,
	chat,
	width,
	named,
	ping,
	open,
}: {
	message: any
	chat: Chat
	width: number
	named: boolean
	ping: boolean
	open(): void
}) {
	const { Text } = Design
	const forwarded = (message.message_snapshots ?? message.messageSnapshots)?.[0]?.message
	const source = forwarded ?? message
	const markup = lib.modules.findByProps<Markup>('parse', 'parseTopic', 'parseInlineReply')
	const format = (content: string) => {
		const known = content.replace(/<@!?(\d+)>/g, (tag, id: string) =>
			lib.stores.UserStore().getUser(id) ? tag : `@${lib.text.nameOf(id, chat.guildId, source.mentions?.find((user: any) => user.id === id))}`,
		)
		return markup
			? markup.parse(known, false, { channelId: chat.channelId, allowLinks: true })
			: lib.text.textOf({ content: known }, chat.guildId).replace(/\|\|[\s\S]+?\|\|/g, '(spoiler)')
	}

	const texts: string[] = source.content ? [source.content] : []
	const notes: string[] = []
	const media: Media[] = []
	const add = (picture: any, video?: boolean, uri?: string) => {
		const found = uri ?? picture?.proxy_url ?? picture?.url
		if (found) media.push({ uri: found, ratio: picture.width && picture.height ? picture.width / picture.height : 16 / 9, video })
	}
	const walk = (parts: any[] = []): void =>
		parts.forEach(part => {
			if (part.type === TEXT_DISPLAY) texts.push(part.content)
			if (part.type === THUMBNAIL) add(part.media)
			if (part.type === GALLERY) part.items?.forEach((item: any) => add(item.media))
			if (part.type === SECTION && part.accessory?.type === THUMBNAIL) add(part.accessory.media)
			walk(part.components)
		})
	walk(source.components)

	for (const file of source.attachments ?? []) {
		const type: string = file.content_type ?? ''
		if (file.filename.startsWith('SPOILER_')) notes.push('[spoiler]')
		else if (type.startsWith('image/')) add(file)
		else if (type.startsWith('video/'))
			add(file, true, `${file.proxy_url}${file.proxy_url.includes('?') ? '&' : '?'}format=jpeg`)
		else notes.push(`[${file.filename}]`)
	}

	const rich: any[] = []
	for (const embed of source.embeds ?? []) {
		const video: string = embed.video?.url ?? ''
		if (embed.type === 'rich') {
			rich.push(embed)
			add(embed.image)
		} else if (embed.type === 'gifv' && /media\.tenor\.com\/.+AAAPo\//.test(video))
			add(embed.video, false, video.replace('AAAPo/', 'AAAAM/').replace(/\.mp4(\?|$)/, '.gif$1'))
		else if (embed.type === 'image' || embed.type === 'gifv') add(embed.image ?? embed.thumbnail)
		else if (embed.type === 'video') add(embed.thumbnail, true)
	}

	for (const sticker of source.sticker_items ?? source.stickerItems ?? []) notes.push(`[sticker: ${sticker.name}]`)
	if (source.poll?.question?.text) notes.push(`[poll: ${source.poll.question.text}]`)
	if (!texts.length && !notes.length && !media.length && !rich.length)
		notes.push(message.type === CALL ? 'Started a call' : '(no text)')

	const author = message.author
	const Play = lookupGeneratedIconComponent('PlayIcon' as never) as ComponentType<any> | undefined

	return (
		<View style={[{ marginTop: 6, gap: 4 }, ping && { borderLeftWidth: 3, borderLeftColor: '#5865f2', paddingLeft: 8 }]}>
			{named && (
				<Text variant="body-xs/semibold" color="text-muted">
					{lib.text.nameOf(author?.id, chat.guildId, author)}
				</Text>
			)}
			{forwarded && (
				<Text variant="body-xs/medium" color="text-muted">
					Forwarded
				</Text>
			)}
			{texts.map((text, index) => (
				<Text key={`text${index}`} variant="body-md/normal" numberOfLines={8}>
					{format(text)}
				</Text>
			))}
			{rich.map((embed, index) => (
				<View
					key={`embed${index}`}
					style={{
						gap: 2,
						paddingLeft: 8,
						borderLeftWidth: 3,
						borderLeftColor: embed.color != null ? `#${embed.color.toString(16).padStart(6, '0')}` : '#4e5058',
					}}
				>
					{!!embed.title && <Text variant="body-sm/semibold">{format(embed.title)}</Text>}
					{!!embed.description && (
						<Text variant="body-sm/normal" numberOfLines={8}>
							{format(embed.description)}
						</Text>
					)}
					{(embed.fields ?? []).map((field: { name: string; value: string }, at: number) => (
						<View key={`field${at}`}>
							<Text variant="body-xs/semibold">{format(field.name)}</Text>
							<Text variant="body-sm/normal">{format(field.value)}</Text>
						</View>
					))}
				</View>
			))}
			{width > 0 &&
				media.slice(0, MEDIA_SHOWN).map((item, index) => {
					const shown = Math.min(width, MEDIA_HEIGHT * item.ratio)
					return (
						<Pressable
							key={`media${index}`}
							accessibilityRole="imagebutton"
							accessibilityLabel={item.video ? 'Open video' : 'Open image'}
							onPress={open}
							style={({ pressed }) => [{ alignSelf: 'flex-start' }, pressed && { opacity: 0.8 }]}
						>
							<Image
								source={{ uri: item.uri }}
								resizeMode="cover"
								style={{ width: shown, height: shown / item.ratio, borderRadius: 8 }}
							/>
							{item.video && Play && (
								<View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
									<View style={{ padding: 10, borderRadius: 24, backgroundColor: 'rgba(0, 0, 0, 0.6)' }}>
										<Play size="md" color="#ffffff" />
									</View>
								</View>
							)}
						</Pressable>
					)
				})}
			{!!notes.length && (
				<Text variant="body-sm/normal" color="text-muted">
					{notes.join('\n')}
				</Text>
			)}
		</View>
	)
}

function Messages({ loaded, chat, open }: { loaded: Loaded; chat: Chat; open(): void }) {
	const { Text } = Design
	const scroll = useRef<ScrollView>(null)
	const [width, setWidth] = useState(0)

	return (
		<ScrollView
			ref={scroll}
			nestedScrollEnabled
			style={{ maxHeight: 320, marginTop: 4 }}
			onLayout={event => setWidth(event.nativeEvent.layout.width)}
			onContentSizeChange={() => !loaded.ping && scroll.current?.scrollToEnd({ animated: false })}
		>
			{loaded.earlier > 0 && (
				<Text variant="body-xs/medium" color="text-muted">
					{`${loaded.earlier}${loaded.more ? '+' : ''} earlier unread`}
				</Text>
			)}
			{loaded.messages.map((message, index) => (
				<Message
					key={message.id}
					message={message}
					chat={chat}
					width={width}
					named={loaded.messages[index - 1]?.author?.id !== message.author?.id}
					ping={message.id === loaded.ping}
					open={open}
				/>
			))}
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
			<Text variant="body-md/semibold" color="text-brand">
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
							<Text variant="body-md/semibold" style={{ color: '#ffffff' }}>
								{letters}
							</Text>
						</View>
					)}
					<View style={{ flex: 1 }}>
						<Text variant="body-md/semibold" numberOfLines={1}>
							{title}
						</Text>
						<Text variant="body-xs/medium" color="text-muted" numberOfLines={1}>
							{subtitle}
						</Text>
					</View>
				</View>
				{typeof loaded === 'object' ? (
					<Messages loaded={loaded} chat={chat} open={() => jump(session, chat)} />
				) : loaded === 'failed' ? (
					<View style={{ gap: 8, marginTop: 8 }}>
						<Text variant="body-sm/normal">Could not load these messages.</Text>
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
					<Text variant="heading-lg/semibold">All caught up</Text>
					<Text variant="body-sm/normal" color="text-muted">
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
					<Text variant="heading-lg/semibold">Catch Up</Text>
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
						<Text variant="body-sm/medium" color="text-muted">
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
				<Text variant="body-xs/medium" color="text-muted" style={{ textAlign: 'center' }}>
					Swipe right to mark read, left to keep it unread
				</Text>
			</View>
		</ActionSheet>
	)
}

function open(pings: boolean) {
	const chats = unreadChats(pings)
	if (!chats.length) return lib.ui.toast("You're all caught up", 'CheckmarkLargeIcon')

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
	lib.youbar.useStores(STORES)
	const height = lib.youbar.useBarHeight()
	const { pings } = lib.settings.read(storage, defaults)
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
					<Text variant="body-xs/semibold" style={{ color: '#ffffff' }}>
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
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		cleanup(lib.youbar.addToYouBar('catch-up', <Floating key="catch-up" storage={jsonStorage} />))
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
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
	)(props),
})
