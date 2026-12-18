// Imports
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched, Stores } from '@valenced/discord/flux'
import { after } from '@valenced/patcher'
import { useEffect, useReducer, useRef } from 'react'
import { Animated, Easing, Image, PanResponder, Pressable, Vibration, View } from 'react-native'
import type { JsonStorage } from '@valenced/json-storage'
import type { ComponentType } from 'react'
import type { Message } from '../shared/stores'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	position: 'center' | 'right'
	layout: 'row' | 'stack'
	autoHide: '0' | '10' | '20' | '30'
	maxBubbles: '1' | '3' | '5'
	everyone: boolean
	respectDnd: boolean
	friendsOnly: boolean
	vibrate: boolean
	showPlace: boolean
}

interface Ping {
	id: number
	key: string
	userId: string
	channelId: string
	guildId?: string | null
	messageId?: string
	count: number
	leaving: boolean
}

type NewPing = Omit<Ping, 'id' | 'count' | 'leaving'>

type Storage = JsonStorage<Settings>

interface SafeArea {
	getSafeAreaInsets(): { top: number }
}

interface SvgLibrary {
	Svg: ComponentType<any>
	Circle: ComponentType<any>
}

interface RingParts {
	Svg: ComponentType<any>
	Track: ComponentType<any>
	Fill: ComponentType<any>
}

// Variables
let lib: SharedApi
const defaults: Settings = {
	position: 'center',
	layout: 'row',
	autoHide: '10',
	maxBubbles: '3',
	everyone: false,
	respectDnd: true,
	friendsOnly: false,
	vibrate: false,
	showPlace: false,
}
const TOASTS = 'modules/toast/native/AppToastContainer.tsx'
const MESSAGE_TYPES = new Set([0, 19, 20, 23])
const SIZE = 56
const RING = 64
const STROKE = 3
const RADIUS = (RING - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const LEAVE_MS = 300
const stores = Stores as unknown as Record<string, any>
const AnimatedView = Animated.View
const listeners = new Set<() => void>()
let pings: Ping[] = []
let nextId = 0
let storage: Storage | undefined
let safeArea: SafeArea | null | undefined
let ringParts: RingParts | null | undefined

// Functions
const settings = () => (storage ? lib.settings.read(storage, defaults) : defaults)
const myId = () => lib.stores.UserStore().getCurrentUser()?.id
const isLive = (id: number) => pings.some(ping => ping.id === id && !ping.leaving)

function topInset() {
	if (safeArea === undefined) safeArea = lib.modules.findByProps<SafeArea>('getSafeAreaInsets') ?? null
	return safeArea?.getSafeAreaInsets?.().top ?? 32
}

function svgParts() {
	if (ringParts !== undefined) return ringParts
	const svg = lib.modules.findByProps<SvgLibrary>('Svg', 'Circle')
	ringParts = svg ? { Svg: svg.Svg, Track: svg.Circle, Fill: Animated.createAnimatedComponent(svg.Circle) } : null
	return ringParts
}

function emit() {
	pings = [...pings]
	for (const listen of listeners) listen()
}

function dismiss(id: number) {
	if (!isLive(id)) return
	pings = pings.map(ping => (ping.id === id ? { ...ping, leaving: true } : ping))
	emit()
	setTimeout(() => {
		pings = pings.filter(ping => ping.id !== id)
		emit()
	}, LEAVE_MS)
}

function dismissWhere(match: (ping: Ping) => boolean) {
	for (const ping of pings) if (match(ping)) dismiss(ping.id)
}

function addPing(ping: NewPing) {
	if (!storage) return
	const existing = pings.find(other => other.key === ping.key && !other.leaving)
	if (existing) {
		pings = pings.map(other => (other === existing ? { ...other, ...ping, count: other.count + 1 } : other))
		emit()
		return
	}

	const id = ++nextId
	pings = [...pings, { ...ping, id, count: 1, leaving: false }]
	emit()
	if (settings().vibrate) Vibration.vibrate(40)

	const live = pings.filter(other => !other.leaving)
	const extra = live.length - Number(settings().maxBubbles)
	for (const old of live.slice(0, Math.max(0, extra))) dismiss(old.id)
}

function isPing(message: Message, guildId: string) {
	const me = myId()
	if (!me) return false
	if (lib.stores.mentionsUser(message, me)) return true

	const guildSettings = stores.UserGuildSettingsStore
	const roles: string[] = stores.GuildMemberStore?.getMember?.(guildId, me)?.roles ?? []
	const roleMentioned = message.mention_roles?.some((role: string) => roles.includes(role))
	if (roleMentioned && !guildSettings?.isSuppressRolesEnabled?.(guildId)) return true

	return !!message.mention_everyone && settings().everyone && !guildSettings?.isSuppressEveryoneEnabled?.(guildId)
}

function shouldShow(message: Message) {
	const me = myId()
	const author = message.author?.id
	if (!author || author === me || !MESSAGE_TYPES.has(message.type)) return false
	const relationships = lib.stores.RelationshipStore() as any
	if (relationships.isBlocked(author) || relationships.isIgnored?.(author)) return false
	if (settings().friendsOnly && !relationships.isFriend?.(author)) return false
	if (stores.StreamerModeStore?.disableNotifications) return false
	if (settings().respectDnd && stores.PresenceStore?.getStatus?.(me) === 'dnd') return false

	const channel = lib.stores.ChannelStore().getChannel(message.channel_id)
	if (!channel || channel.id === lib.stores.SelectedChannelStore().getChannelId()) return false

	const guildSettings = stores.UserGuildSettingsStore
	if (!channel.guild_id) return !guildSettings?.isChannelMuted?.(null, channel.id)

	const channelLevel = guildSettings?.getChannelMessageNotifications?.(channel.guild_id, channel.id)
	const level = channelLevel == null || channelLevel === 3 ? guildSettings?.getMessageNotifications?.(channel.guild_id) : channelLevel
	if (level === 2) return false
	return isPing(message, channel.guild_id)
}

function placeOf(ping: Ping) {
	const channel = lib.stores.ChannelStore().getChannel(ping.channelId)
	if (!channel) return ''
	return channel.guild_id || channel.name ? lib.stores.channelName(ping.channelId) : 'DM'
}

function open(ping: Ping) {
	if (ping.channelId) lib.modules.openChannel(ping.channelId, ping.guildId, ping.messageId)
	dismiss(ping.id)
}

function ServerBadge({ guildId }: { guildId: string }) {
	const guild = lib.stores.GuildStore().getGuild(guildId) as any
	const icon = guild?.getIconURL?.(64) as string | undefined
	const shape = { width: 22, height: 22, borderRadius: 7 }

	return (
		<View style={{ position: 'absolute', right: 0, bottom: 0, padding: 2, borderRadius: 9, backgroundColor: '#000000' }}>
			{icon ? (
				<Image source={{ uri: icon }} style={shape} />
			) : (
				<View style={[shape, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#4e5058' }]}>
					<Design.Text variant="body-xs/semibold" style={{ color: '#ffffff' }}>
						{(guild?.name ?? '?').slice(0, 2)}
					</Design.Text>
				</View>
			)}
		</View>
	)
}

function Ring({ left }: { left: Animated.Value }) {
	const parts = svgParts()
	if (!parts) return null
	const { Svg, Track, Fill } = parts
	const circle = { cx: RING / 2, cy: RING / 2, r: RADIUS, strokeWidth: STROKE, fill: 'none' }

	return (
		<Svg
			width={RING}
			height={RING}
			pointerEvents="none"
			style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}
		>
			<Track {...circle} stroke="rgba(255, 255, 255, 0.2)" />
			<Fill
				{...circle}
				stroke="#ffffff"
				strokeLinecap="round"
				strokeDasharray={CIRCUMFERENCE}
				strokeDashoffset={left.interpolate({ inputRange: [0, 1], outputRange: [CIRCUMFERENCE, 0] })}
			/>
		</Svg>
	)
}

function Bubble({ ping, overlap, label }: { ping: Ping; overlap: boolean; label?: string }) {
	const y = useRef(new Animated.Value(-110)).current
	const opacity = useRef(new Animated.Value(0)).current
	const scale = useRef(new Animated.Value(1)).current
	const left = useRef(new Animated.Value(1)).current
	const seconds = Number(settings().autoHide)
	const user = lib.stores.UserStore().getUser(ping.userId) as any
	const name = lib.stores.displayName(user)
	const avatar = user?.getAvatarURL?.(undefined, 128) as string | undefined
	const guild = ping.guildId ? lib.stores.GuildStore().getGuild(ping.guildId)?.name : undefined
	const times = ping.count > 1 && `${ping.count} times`
	const spoken = [`${name} pinged you`, placeOf(ping), guild, times].filter(Boolean).join(', ')

	const countdown = (fraction: number) => {
		if (!seconds || !isLive(ping.id)) return
		Animated.timing(left, {
			toValue: 0,
			duration: fraction * seconds * 1000,
			easing: Easing.linear,
			useNativeDriver: false,
		}).start(({ finished }) => {
			if (finished) dismiss(ping.id)
		})
	}
	const pause = () => left.stopAnimation()
	const resume = () => left.stopAnimation(countdown)

	const snapBack = () => {
		Animated.spring(y, { toValue: 0, useNativeDriver: true }).start()
		Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }).start()
		resume()
	}

	const swipe = useRef(
		PanResponder.create({
			onMoveShouldSetPanResponder: (_, move) => Math.abs(move.dy) > 6 && Math.abs(move.dy) > Math.abs(move.dx),
			onPanResponderGrant: pause,
			onPanResponderMove: (_, move) => {
				y.setValue(move.dy < 0 ? move.dy : move.dy * 0.25)
				opacity.setValue(1 - Math.min(1, Math.max(0, -move.dy) / 140) * 0.6)
			},
			onPanResponderRelease: (_, move) => {
				if (move.dy < -60 || (move.dy < -20 && move.vy < -0.6)) dismiss(ping.id)
				else snapBack()
			},
			onPanResponderTerminate: snapBack,
		}),
	).current

	useEffect(() => {
		Animated.spring(y, { toValue: 0, friction: 6, tension: 80, useNativeDriver: true }).start()
		Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start()
	}, [])

	useEffect(() => {
		if (ping.leaving) return
		left.setValue(1)
		countdown(1)
		return pause
	}, [ping.count, ping.leaving])

	useEffect(() => {
		if (ping.count < 2) return
		scale.setValue(1.25)
		Animated.spring(scale, { toValue: 1, friction: 4, useNativeDriver: true }).start()
	}, [ping.count])

	useEffect(() => {
		if (!ping.leaving) return
		Animated.parallel([
			Animated.timing(y, { toValue: -60, duration: LEAVE_MS, useNativeDriver: true }),
			Animated.timing(opacity, { toValue: 0, duration: LEAVE_MS, useNativeDriver: true }),
		]).start()
	}, [ping.leaving])

	return (
		<AnimatedView
			{...swipe.panHandlers}
			pointerEvents={ping.leaving ? 'none' : 'auto'}
			style={{ opacity, marginLeft: overlap ? -RING / 2 + 4 : 0, alignItems: 'center', transform: [{ translateY: y }, { scale }] }}
		>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={spoken}
				accessibilityHint="Opens the message. Swipe up or hold to dismiss."
				onPress={() => open(ping)}
				onLongPress={() => dismiss(ping.id)}
				onPressIn={pause}
				onPressOut={resume}
			>
				<View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
					{seconds > 0 && <Ring left={left} />}
					<View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden', backgroundColor: '#4e5058' }}>
						{avatar && <Image source={{ uri: avatar }} style={{ width: SIZE, height: SIZE }} />}
					</View>
				</View>
				{ping.guildId && <ServerBadge guildId={ping.guildId} />}
				{ping.count > 1 && (
					<View
						style={{
							position: 'absolute',
							top: 0,
							right: 0,
							minWidth: 20,
							height: 20,
							borderRadius: 10,
							paddingHorizontal: 4,
							alignItems: 'center',
							justifyContent: 'center',
							backgroundColor: '#f23f43',
						}}
					>
						<Design.Text variant="body-xs/semibold" style={{ color: '#ffffff' }}>
							{ping.count}
						</Design.Text>
					</View>
				)}
			</Pressable>
			{label ? (
				<Design.Text
					variant="body-xs/medium"
					numberOfLines={1}
					style={{ color: '#ffffff', maxWidth: RING + 12, marginTop: 4, textAlign: 'center' }}
				>
					{label}
				</Design.Text>
			) : null}
		</AnimatedView>
	)
}

function Bubbles({ storage }: { storage: Storage }) {
	const [, rerender] = useReducer((count: number) => count + 1, 0)
	storage.use()
	useEffect(() => {
		listeners.add(rerender)
		return () => {
			listeners.delete(rerender)
		}
	}, [])

	if (!pings.length) return null
	const { position, layout, showPlace } = lib.settings.read(storage, defaults)
	const stack = layout === 'stack'

	return (
		<View
			pointerEvents="box-none"
			style={{
				position: 'absolute',
				top: topInset() + 8,
				left: 0,
				right: 0,
				flexDirection: 'row',
				flexWrap: 'wrap',
				justifyContent: position === 'right' ? 'flex-end' : 'center',
				paddingHorizontal: 16,
				alignItems: 'flex-start',
				gap: stack ? 0 : 12,
			}}
		>
			{pings.map((ping, index) => (
				<Bubble
					key={ping.id}
					ping={ping}
					overlap={stack && index > 0}
					label={showPlace && (!stack || index === pings.length - 1) ? placeOf(ping) : undefined}
				/>
			))}
		</View>
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		storage = jsonStorage
		pings = []

		const host = (rendered: unknown) => (
			<>
				{rendered}
				<Bubbles storage={jsonStorage} />
			</>
		)

		cleanup(
			() => {
				storage = undefined
				pings = []
				emit()
			},
			lib.dmrow.onModule(TOASTS, (module: any) => {
				if (typeof module?.default === 'function') cleanup(after(module, 'default', host))
				else if (typeof module?.default?.type === 'function') cleanup(after(module.default, 'type', host))
			}),
			onFluxEventDispatched<{ message?: Message; optimistic?: boolean }>('MESSAGE_CREATE', payload => {
				const { message } = payload
				if (message && !payload.optimistic && shouldShow(message))
					addPing({
						key: `${message.author.id}:${message.channel_id}`,
						userId: message.author.id,
						channelId: message.channel_id,
						guildId: lib.stores.ChannelStore().getChannel(message.channel_id)?.guild_id,
						messageId: message.id,
					})
				return payload
			}),
			onFluxEventDispatched<{ channelId?: string }>('CHANNEL_SELECT', payload => {
				if (payload.channelId) dismissWhere(ping => ping.channelId === payload.channelId)
				return payload
			}),
			onFluxEventDispatched<{ id?: string }>('MESSAGE_DELETE', payload => {
				if (payload.id) dismissWhere(ping => ping.messageId === payload.id)
				return payload
			}),
			onFluxEventDispatched<{ ids?: string[] }>('MESSAGE_DELETE_BULK', payload => {
				const ids = payload.ids ?? []
				dismissWhere(ping => !!ping.messageId && ids.includes(ping.messageId))
				return payload
			}),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[
			{
				type: 'note',
				text: 'A bubble with the avatar of whoever pings you drops in at the top. Tap it to open the message, or swipe it up or hold it to dismiss.',
			},
			{
				type: 'choice',
				key: 'position',
				label: 'Position',
				options: [
					{ label: 'Center', value: 'center' },
					{ label: 'Right', value: 'right' },
				],
			},
			{
				type: 'choice',
				key: 'autoHide',
				label: 'Hide after',
				options: [
					{ label: 'Never', value: '0' },
					{ label: '10 seconds', value: '10' },
					{ label: '20 seconds', value: '20' },
					{ label: '30 seconds', value: '30' },
				],
			},
			{
				type: 'choice',
				key: 'layout',
				label: 'Layout',
				options: [
					{ label: 'Row', value: 'row' },
					{ label: 'Stack', value: 'stack' },
				],
			},
			{
				type: 'choice',
				key: 'maxBubbles',
				label: 'Most bubbles at once',
				options: [
					{ label: '1', value: '1' },
					{ label: '3', value: '3' },
					{ label: '5', value: '5' },
				],
			},
			{ type: 'switch', key: 'everyone', label: '@everyone and @here' },
			{ type: 'switch', key: 'showPlace', label: 'Show where the ping came from' },
			{ type: 'switch', key: 'friendsOnly', label: 'Only from friends' },
			{ type: 'switch', key: 'vibrate', label: 'Vibrate' },
			{ type: 'switch', key: 'respectDnd', label: 'Hide while Do Not Disturb' },
		],
		() => {
			const { TableRow, TableRowGroup } = Design
			const test = () => {
				const channelId = lib.stores.SelectedChannelStore().getChannelId() ?? ''
				addPing({
					key: 'test',
					userId: myId() ?? '',
					channelId,
					guildId: lib.stores.ChannelStore().getChannel(channelId)?.guild_id,
				})
			}

			return (
				<TableRowGroup title="Try it">
					<TableRow label="Show test bubble" arrow onPress={test} />
				</TableRowGroup>
			)
		},
	)(props),
})
