// Imports
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { lookupModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { ReactNativeSafeAreaContext } from '@valenced/externals/react-native-safe-area-context'
import { after } from '@valenced/patcher'
import { afterJSX } from '@valenced/react/jsx-runtime'
import { getErrorStack } from '@valenced/utils/error'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { cloneElement, Component, isValidElement, memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
	Animated,
	BackHandler,
	FlatList,
	Image,
	Keyboard,
	Pressable,
	ScrollView,
	StyleSheet,
	TextInput,
	useWindowDimensions,
	View,
} from 'react-native'
import type { ImageSourcePropType } from 'react-native'
import type { Channel } from '../shared/stores'
import type { SharedApi } from '../shared'

// Types
interface Anchor {
	measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void
}

interface Shown {
	key: number
	channelId: string
	anchor: Anchor
}

interface ChatInput {
	insertText(text: string, range: null, focus: boolean): void
	handleSelectGIF(gif: Gif): void
	handleSelectSticker(sticker: Sticker): unknown
	setText(text: string): void
}

interface ChatInputs {
	getBestActiveInputForChannelId(id: string): ChatInput | undefined
}

interface Emoji {
	id?: string
	name: string
	uniqueName?: string
	guildId?: string
	animated?: boolean
	surrogates?: string
	optionallyDiverseSequence?: string
	url?: string | number
}

interface Sticker {
	id: string
	name: string
	format_type: number
	guild_id?: string
	available?: boolean
}

interface Gif {
	url: string
	src: string
	gifSrc?: string
	width: number
	height: number
	format?: number
}

interface Card {
	key: string
	label: string
	src?: string
	ratio?: number
	tile?: boolean
	star?: boolean
	press(): void
}

interface Tile {
	name: string
	src: string
	trending?: boolean
}

interface Item {
	key: string
	image(): ImageSourcePropType | undefined
	label: string
	from?: string
	locked: boolean
	popular?: boolean
	use(input: ChatInput): void
}

interface Section {
	key: string
	title: string
	icon: ReactNode
	items: Item[]
	fresh?: Item[]
}

interface Row {
	key: string
	kind: 'head' | 'row' | 'new'
	section: number
	height: number
	offset: number
	items: Item[]
}

type Tab = 'gif' | 'sticker' | 'emoji'

// Variables
let lib: SharedApi
const BUTTON = 'modules/chat_input/native/accessories/ChatInputExpressionButton.tsx'
const TOASTS = 'modules/toast/native/AppToastContainer.tsx'
const EMOJI_UTILS = 'utils/EmojiUtils.tsx'
const UNICODE = 'modules/emojis/UnicodeEmojis.tsx'
const SENDABLE = 'modules/stickers/StickerSendability.tsx'
const CHAT = 3
const HEIGHT = 460
const MAX_WIDTH = 440
const GAP = 8
const RAIL = 48
const HEAD = 32
const PADDING = 20
const GIF_HEIGHT = 110
const GIF_MAX_HEIGHT = 240
const GIF_GAP = 8
const GIF_FORMAT = 'tinywebp'
const GIF_IMAGE = 1
const RECENT_STICKERS = 16
const NEW = '#248046'
const POPULAR = '#e8743b'
const MUTED = '#949ba4'
const TABS: [Tab, string][] = [
	['gif', 'GIFs'],
	['sticker', 'Stickers'],
	['emoji', 'Emoji'],
]
const HINTS: Record<Tab, string> = { gif: 'Search Tenor', sticker: 'Find stickers', emoji: 'Find the perfect emoji' }
const CATEGORIES: Record<string, string> = {
	people: 'People',
	nature: 'Nature',
	food: 'Food & Drink',
	activity: 'Activities',
	travel: 'Travel & Places',
	objects: 'Objects',
	symbols: 'Symbols',
	flags: 'Flags',
}
const AnimatedView = Animated.View
const listeners = new Set<() => void>()
const icons = new Map<string, any>()
const gifs = new Map<string, Gif[]>()
let shown: Shown | undefined
let report: ((error: string) => void) | undefined
let useStyles: (() => Record<string, any>) | undefined
let inputs: ChatInputs | undefined
let unicodeSections: Section[] | undefined
let tiles: Tile[] | undefined

// Functions
function load(path: string): any {
	const found = lookupModuleWithImportedPath(path) as unknown
	return Array.isArray(found) ? found[0] : undefined
}

const color = (name: string, fallback: string) =>
	((Tokens.default.colors as unknown as Record<string, unknown>)[name] ?? fallback) as string

const refresh = () => {
	for (const listener of listeners) listener()
}

function close() {
	if (!shown) return
	shown = undefined
	refresh()
}

const chatInput = (channelId: string) =>
	(inputs ??= lib.modules.findByProps<ChatInputs>('getBestActiveInputForChannelId'))?.getBestActiveInputForChannelId(channelId)

function send(use: (input: ChatInput) => void) {
	const input = shown && chatInput(shown.channelId)
	if (input) use(input)
	else lib.ui.toast("Couldn't find the chat box")
	close()
}

const locale = () => (lib.stores.storeNamed('LocaleStore')?.locale as string | undefined) ?? 'en-US'

function loadTiles() {
	if (tiles) return
	tiles = []
	lib.modules.rest<{ categories: Tile[]; gifs: Gif[] }>('get', { url: '/gifs/trending', query: { media_format: GIF_FORMAT, locale: locale() } })
		.then(({ body }) => {
			const preview = body.gifs?.[0]
			tiles = [
				...(preview ? [{ name: 'Trending GIFs', src: preview.src, trending: true }] : []),
				...body.categories.map(category => ({ name: category.name, src: category.src })),
			]
			refresh()
		})
		.catch(() => {
			tiles = undefined
			lib.ui.toast("Couldn't load GIFs")
		})
}

function loadGifs(key: string, url: string, query: Record<string, string | number>) {
	if (gifs.has(key)) return
	gifs.set(key, [])
	lib.modules.rest<any[]>('get', { url, query: { ...query, media_format: GIF_FORMAT, locale: locale(), limit: 50 } })
		.then(({ body }) => {
			gifs.set(
				key,
				body.map(gif => ({ id: gif.id, url: gif.url, src: gif.src, gifSrc: gif.gif_src, width: gif.width, height: gif.height, format: GIF_IMAGE })),
			)
			refresh()
		})
		.catch(() => {
			gifs.delete(key)
			lib.ui.toast("Couldn't load GIFs")
		})
}

function open(anchor: Anchor | null) {
	const channelId = lib.stores.SelectedChannelStore().getChannelId()
	if (!anchor?.measureInWindow || !channelId || !chatInput(channelId)) return false
	if (shown) close()
	else {
		Keyboard.dismiss()
		shown = { key: Date.now(), channelId, anchor }
		refresh()
		loadTiles()
		lib.stores.storeNamed('StickersStore')?.getAllGuildStickers()
	}
	return true
}

function chunk<T>(list: T[], size: number) {
	const rows: T[][] = []
	for (let index = 0; index < list.length; index += size) rows.push(list.slice(index, index + size))
	return rows
}

const preview = (src: string) =>
	/\.(mp4|webm)(\?|$)/.test(src) ? src.replace('AAAPo/', 'AAAAM/').replace(/\.(mp4|webm)/, '.gif') : src

const guildName = (guildId?: string | null) =>
	guildId ? (lib.stores.GuildStore().getGuild(guildId) as { name?: string } | undefined)?.name : undefined

function sortGuilds(ids: string[], current?: string) {
	const order: string[] = lib.stores.storeNamed('SortedGuildStore')?.getFlattenedGuildIds?.() ?? []
	const rank = new Map(order.map((id, index) => [id, index]))
	const place = (id: string) => (id === current ? -1 : rank.get(id) ?? order.length)
	return [...ids].sort((a, b) => place(a) - place(b))
}

function guildIcon(guildId: string, style: Record<string, any>) {
	const guild = lib.stores.GuildStore().getGuild(guildId) as { name?: string; icon?: string } | undefined
	if (guild?.icon)
		return <Image source={{ uri: `https://cdn.discordapp.com/icons/${guildId}/${guild.icon}.png?size=64` }} style={style.guild} fadeDuration={0} />
	const letters = (guild?.name ?? '?').split(/\s+/).map(word => word[0]).join('').slice(0, 3)
	return (
		<View style={style.guild}>
			<Design.Text variant="body-xs/semibold" color="text-default">
				{letters}
			</Design.Text>
		</View>
	)
}

function Icon({ name, fallback }: { name: string; fallback: string }) {
	if (!icons.has(name)) icons.set(name, lookupGeneratedIconComponent(name as never))
	const Found = icons.get(name)
	if (Found) return <Found size="xs" />
	return (
		<Design.Text variant="body-sm/semibold" color="text-muted">
			{fallback}
		</Design.Text>
	)
}

function emojiItem(emoji: Emoji, locked = false, popular?: boolean): Item {
	return {
		key: emoji.id ?? emoji.uniqueName ?? emoji.name,
		image: () => {
			if (emoji.id) return { uri: `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? 'gif' : 'webp'}?size=48` }
			return typeof emoji.url === 'string' ? { uri: emoji.url } : emoji.url
		},
		label: `:${emoji.uniqueName ?? emoji.name}:`,
		from: guildName(emoji.guildId),
		locked,
		popular,
		use: input => input.insertText(emoji.id ? `:${emoji.name}:` : emoji.optionallyDiverseSequence ?? emoji.surrogates ?? `:${emoji.name}:`, null, true),
	}
}

function unicode() {
	if (unicodeSections) return unicodeSections
	const emojis = load(UNICODE)?.default
	if (!emojis) return []
	unicodeSections = (emojis.getCategories() as string[])
		.map(id => {
			const items = ((emojis.getByCategory(id) ?? []) as Emoji[]).map(emoji => emojiItem(emoji))
			return {
				key: id,
				title: CATEGORIES[id] ?? id,
				icon: items[0] && <Image source={items[0].image()} style={{ width: 22, height: 22 }} fadeDuration={0} />,
				items,
			}
		})
		.filter(section => section.items.length)
	return unicodeSections
}

function emojiSections(channel: Channel, style: Record<string, any>): Section[] {
	const store = lib.stores.storeNamed('EmojiStore')
	const guildId = channel.guild_id ?? undefined
	const context = store.getDisambiguatedEmojiContext(guildId)
	const reasons = load(EMOJI_UTILS)?.default?.getEmojiUnavailableReasons
	const items = (emojis: Emoji[] | undefined, popular?: boolean) => {
		if (!emojis?.length) return []
		if (!reasons) return emojis.map(emoji => emojiItem(emoji, false, popular))
		const { emojisUnfiltered, emojisDisabled } = reasons({ categoryEmojis: emojis, channel, guildId, intention: CHAT })
		return (emojisUnfiltered as Emoji[]).map(emoji => emojiItem(emoji, emojisDisabled.has(emoji.id), popular))
	}

	const sections: Section[] = []
	if (guildId)
		sections.push({
			key: 'top',
			title: `Top emojis in ${guildName(guildId) ?? 'this server'}`,
			icon: <Icon name="TrophyIcon" fallback="★" />,
			items: items(context.getTopEmojiWithoutFetchingLatest(guildId), true),
			fresh: items(context.getNewlyAddedEmojiForGuild(guildId)),
		})
	sections.push(
		{ key: 'recent', title: 'Frequently used', icon: <Icon name="ClockIcon" fallback="◷" />, items: items(context.getFrequentlyUsedEmojisWithoutFetchingLatest()) },
		{ key: 'favorites', title: 'Favorites', icon: <Icon name="StarIcon" fallback="☆" />, items: items(context.favoriteEmojisWithoutFetchingLatest) },
	)

	const grouped: Map<string, Emoji[]> = context.getGroupedCustomEmoji() ?? new Map()
	for (const id of sortGuilds([...grouped.keys()], guildId)) {
		const hidden: Set<string> | undefined = store.getHiddenEmojiIds?.(id)
		sections.push({
			key: id,
			title: guildName(id) ?? '',
			icon: guildIcon(id, style),
			items: items(grouped.get(id)?.filter(emoji => !hidden?.has(emoji.id!))),
		})
	}

	return [...sections, ...unicode()].filter(section => section.items.length || section.fresh?.length)
}

function stickerSections(channel: Channel, style: Record<string, any>): Section[] {
	const store = lib.stores.storeNamed('StickersStore')
	const frecency = lib.stores.storeNamed('UserSettingsProtoStore')?.frecencyWithoutFetchingLatest
	const sendable = load(SENDABLE)?.isSendableSticker
	const user = lib.stores.UserStore().getCurrentUser()
	const item = (sticker: Sticker): Item => ({
		key: sticker.id,
		image: () =>
			sticker.format_type === 3
				? undefined
				: { uri: `https://media.discordapp.net/stickers/${sticker.id}.${sticker.format_type === 4 ? 'gif' : 'png'}?size=160` },
		label: sticker.name,
		from: guildName(sticker.guild_id),
		locked: sticker.available === false || (sendable ? !sendable(sticker, user, channel) : false),
		use: input => {
			if (input.handleSelectSticker(sticker)) input.setText('')
		},
	})
	const byIds = (ids: string[]) => ids.map(id => store?.getStickerById(id) as Sticker | undefined).filter((sticker): sticker is Sticker => !!sticker).map(item)

	const used = Object.entries((frecency?.stickerFrecency?.stickers ?? {}) as Record<string, { score?: number; totalUses?: number }>)
		.sort(([, a], [, b]) => (b.score ?? b.totalUses ?? 0) - (a.score ?? a.totalUses ?? 0))
		.slice(0, RECENT_STICKERS)
		.map(([id]) => id)
	const all = store?.getAllGuildStickers()
	const guilds = new Map<string, Sticker[]>(typeof all?.get === 'function' ? all : Object.entries(all ?? {}))

	const sections: Section[] = [
		{ key: 'recent', title: 'Frequently used', icon: <Icon name="ClockIcon" fallback="◷" />, items: byIds(used) },
		{ key: 'favorites', title: 'Favorites', icon: <Icon name="StarIcon" fallback="☆" />, items: byIds(frecency?.favoriteStickers?.stickerIds ?? []) },
		...sortGuilds([...guilds.keys()], channel.guild_id ?? undefined).map(id => ({
			key: id,
			title: guildName(id) ?? '',
			icon: guildIcon(id, style),
			items: (guilds.get(id) ?? []).map(item),
		})),
	]
	return sections.filter(section => section.items.length)
}

function styles() {
	useStyles ??= Design.createStyles({
		panel: {
			position: 'absolute',
			right: GAP,
			backgroundColor: color('BACKGROUND_SURFACE_HIGH', '#26272c'),
			borderColor: color('BORDER_SUBTLE', '#35363c'),
			borderWidth: 1,
			borderRadius: 14,
			overflow: 'hidden',
			elevation: 12,
		},
		tabs: { flexDirection: 'row', gap: 4, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8 },
		tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
		tabOn: { backgroundColor: color('BACKGROUND_MOD_STRONG', '#3c3d44') },
		pressed: { backgroundColor: color('BACKGROUND_MOD_SUBTLE', '#2f3036') },
		searchRow: {
			paddingHorizontal: 12,
			paddingBottom: 12,
			borderBottomWidth: 1,
			borderColor: color('BORDER_SUBTLE', '#35363c'),
		},
		search: {
			flexDirection: 'row',
			alignItems: 'center',
			gap: 8,
			height: 38,
			paddingHorizontal: 8,
			borderRadius: 8,
			borderWidth: 2,
			borderColor: 'transparent',
			backgroundColor: color('BACKGROUND_BASE_LOWER', '#1c1d21'),
		},
		searchOn: { borderColor: color('TEXT_BRAND', '#5865f2') },
		input: { flex: 1, padding: 0, fontSize: 15, color: color('TEXT_DEFAULT', '#f2f3f5') },
		body: { flex: 1, flexDirection: 'row' },
		rail: { width: RAIL, flexGrow: 0, flexShrink: 0, backgroundColor: color('BACKGROUND_BASE_LOWER', '#202125') },
		railList: { alignItems: 'center', gap: 4, paddingVertical: 8 },
		railItem: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
		railOn: { backgroundColor: color('BACKGROUND_MOD_STRONG', '#3c3d44') },
		guild: {
			width: 28,
			height: 28,
			borderRadius: 14,
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: color('BACKGROUND_MOD_STRONG', '#34353b'),
		},
		list: { flex: 1, paddingLeft: 12, paddingRight: 8 },
		head: {
			height: HEAD,
			flexDirection: 'row',
			alignItems: 'center',
			gap: 6,
			backgroundColor: color('BACKGROUND_SURFACE_HIGH', '#26272c'),
		},
		closedChevron: { transform: [{ rotate: '-90deg' }] },
		row: { flexDirection: 'row' },
		fresh: {
			flexDirection: 'row',
			alignSelf: 'flex-start',
			borderWidth: 1,
			borderColor: NEW,
			borderRadius: 8,
			marginTop: 2,
		},
		tag: {
			position: 'absolute',
			left: -1,
			bottom: -12,
			flexDirection: 'row',
			paddingHorizontal: 6,
			paddingVertical: 1,
			borderBottomLeftRadius: 6,
			borderBottomRightRadius: 6,
			backgroundColor: NEW,
		},
		cell: { alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
		locked: { opacity: 0.35 },
		footer: {
			height: 52,
			flexDirection: 'row',
			alignItems: 'center',
			gap: 12,
			paddingHorizontal: 12,
			borderTopWidth: 1,
			borderColor: color('BORDER_SUBTLE', '#35363c'),
			backgroundColor: color('BACKGROUND_BASE_LOWER', '#202125'),
		},
		names: { flex: 1 },
		popular: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: POPULAR },
		gifs: { padding: 12, gap: 8 },
		gifRow: { flexDirection: 'row', gap: GIF_GAP },
		tileName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
		gif: {
			borderRadius: 8,
			overflow: 'hidden',
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: color('BACKGROUND_MOD_STRONG', '#34353b'),
		},
		shade: { backgroundColor: 'rgba(0, 0, 0, 0.45)' },
		back: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 4 },
		empty: { padding: PADDING, alignItems: 'center' },
	}) as () => Record<string, any>
	return useStyles!()
}

const Cell = memo(function Cell({ item, size, inspect }: { item: Item; size: number; inspect(item: Item): void }) {
	const style = styles()
	const image = item.image()
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={item.label}
			accessibilityState={{ disabled: item.locked }}
			onPress={() => (item.locked ? lib.ui.toast("You can't use this here") : send(item.use))}
			onLongPress={() => inspect(item)}
			style={({ pressed }) => [style.cell, { width: size, height: size }, pressed && style.pressed, item.locked && style.locked]}
		>
			{image ? (
				<Image source={image} style={{ width: size - 8, height: size - 8 }} resizeMode="contain" fadeDuration={0} />
			) : (
				<Design.Text variant="body-xs/medium" color="text-muted" numberOfLines={2}>
					{item.label}
				</Design.Text>
			)}
		</Pressable>
	)
})

function Footer({ item }: { item?: Item }) {
	const style = styles()
	if (!item) return <View style={style.footer} />
	const image = item.image()
	return (
		<View style={style.footer}>
			{image && <Image source={image} style={{ width: 32, height: 32 }} resizeMode="contain" fadeDuration={0} />}
			<View style={style.names}>
				<Design.Text variant="body-md/semibold" color="text-default" numberOfLines={1}>
					{item.label}
				</Design.Text>
				{item.from && (
					<Design.Text variant="body-xs/medium" color="text-muted" numberOfLines={1}>
						from {item.from}
					</Design.Text>
				)}
			</View>
			{item.popular && (
				<View style={style.popular}>
					<Icon name="FireIcon" fallback="" />
					<Design.Text variant="body-xs/semibold" color="text-default" style={{ color: '#ffffff' }}>
						POPULAR
					</Design.Text>
				</View>
			)}
		</View>
	)
}

function Grid({ sections, columns, size, rail }: { sections: Section[]; columns: number; size: number; rail: boolean }) {
	const style = styles()
	const list = useRef<FlatList<Row>>(null)
	const [closed, setClosed] = useState<string[]>([])
	const [current, setCurrent] = useState(0)
	const [inspected, setInspected] = useState<Item>()

	const { rows, starts, sticky } = useMemo(() => {
		const rows: Row[] = []
		const starts: number[] = []
		let offset = 0
		const add = (row: Omit<Row, 'offset'>) => {
			rows.push({ ...row, offset })
			offset += row.height
		}
		sections.forEach((section, index) => {
			starts.push(offset)
			if (section.title) add({ key: `${section.key}:head`, kind: 'head', section: index, height: HEAD, items: [] })
			if (closed.includes(section.key)) return
			chunk(section.items, columns).forEach((items, line) =>
				add({ key: `${section.key}:${line}`, kind: 'row', section: index, height: size, items }),
			)
			chunk(section.fresh ?? [], columns).forEach((items, line) =>
				add({ key: `${section.key}:new${line}`, kind: 'new', section: index, height: size + 18, items }),
			)
		})
		return { rows, starts, sticky: rows.flatMap((row, index) => (row.kind === 'head' ? [index] : [])) }
	}, [sections, closed, columns, size])

	const render = useCallback(
		({ item: row }: { item: Row }) => {
			const section = sections[row.section]
			if (row.kind === 'head') {
				const isClosed = closed.includes(section.key)
				return (
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ expanded: !isClosed }}
						onPress={() => setClosed(keys => (isClosed ? keys.filter(key => key !== section.key) : [...keys, section.key]))}
						style={style.head}
					>
						{section.icon}
						<Design.Text variant="body-sm/semibold" color="text-muted" numberOfLines={1} style={{ flexShrink: 1 }}>
							{section.title}
						</Design.Text>
						<View style={isClosed && style.closedChevron}>
							<Icon name="ChevronSmallDownIcon" fallback="⌄" />
						</View>
					</Pressable>
				)
			}
			const cells = row.items.map(item => <Cell key={item.key} item={item} size={size} inspect={setInspected} />)
			if (row.kind === 'row') return <View style={style.row}>{cells}</View>
			return (
				<View style={style.fresh}>
					{cells}
					<View style={style.tag}>
						<Design.Text variant="body-xs/semibold" color="text-default" style={{ color: '#ffffff' }}>
							✦ NEW
						</Design.Text>
					</View>
				</View>
			)
		},
		[sections, closed, size, style],
	)

	const layout = useCallback((_: unknown, index: number) => ({ length: rows[index].height, offset: rows[index].offset, index }), [rows])

	if (!sections.length)
		return (
			<View style={[style.body, style.empty]}>
				<Design.Text variant="body-sm/medium" color="text-muted">
					Nothing found
				</Design.Text>
			</View>
		)

	return (
		<>
			<View style={style.body}>
				{rail && (
					<ScrollView style={style.rail} contentContainerStyle={style.railList} showsVerticalScrollIndicator={false}>
						{sections.map((section, index) => (
							<Pressable
								key={section.key}
								accessibilityRole="button"
								accessibilityLabel={section.title}
								onPress={() => {
									setCurrent(index)
									list.current?.scrollToOffset({ offset: starts[index], animated: false })
								}}
								style={({ pressed }) => [style.railItem, index === current && style.railOn, pressed && style.pressed]}
							>
								{section.icon}
							</Pressable>
						))}
					</ScrollView>
				)}
				<FlatList
					ref={list}
					style={style.list}
					data={rows}
					keyExtractor={row => row.key}
					renderItem={render}
					getItemLayout={layout}
					stickyHeaderIndices={sticky}
					keyboardShouldPersistTaps="handled"
					initialNumToRender={10}
					maxToRenderPerBatch={8}
					windowSize={5}
					scrollEventThrottle={64}
					onScroll={event => {
						const y = event.nativeEvent.contentOffset.y + 1
						let index = 0
						starts.forEach((start, at) => {
							if (start <= y) index = at
						})
						if (index !== current) setCurrent(index)
					}}
				/>
			</View>
			<Footer item={inspected ?? sections[0].items[0] ?? sections[0].fresh?.[0]} />
		</>
	)
}

const Emojis = memo(function Emojis({ channel, query, size }: { channel: Channel; query: string; size: number }) {
	const style = styles()
	const sections = useMemo((): Section[] => {
		if (!query) return emojiSections(channel, style)
		const found = lib.stores.storeNamed('EmojiStore').searchWithoutFetchingLatest({ channel, query, count: 80, intention: CHAT })
		const items = [
			...((found?.unlocked ?? []) as Emoji[]).map(emoji => emojiItem(emoji)),
			...((found?.locked ?? []) as Emoji[]).map(emoji => emojiItem(emoji, true)),
		]
		return items.length ? [{ key: 'search', title: '', icon: null, items }] : []
	}, [channel.id, query])
	return <Grid key={query ? 'search' : 'all'} sections={sections} columns={8} size={size} rail={!query} />
})

const Stickers = memo(function Stickers({ channel, query, size }: { channel: Channel; query: string; size: number }) {
	const style = styles()
	const [loads, update] = useReducer((count: number) => count + 1, 0)

	useEffect(() => {
		const store = lib.stores.storeNamed('StickersStore')
		store?.addChangeListener(update)
		return () => store?.removeChangeListener(update)
	}, [])

	const all = useMemo(() => stickerSections(channel, style), [channel.id, loads])
	const sections = useMemo((): Section[] => {
		if (!query) return all
		const needle = query.toLowerCase()
		const seen = new Set<string>()
		const items = all
			.flatMap(section => section.items)
			.filter(item => {
				if (seen.has(item.key) || !item.label.toLowerCase().includes(needle)) return false
				seen.add(item.key)
				return true
			})
		return items.length ? [{ key: 'search', title: '', icon: null, items }] : []
	}, [all, query])
	return <Grid key={query ? 'search' : 'all'} sections={sections} columns={4} size={size} rail={!query} />
})

const GifCard = memo(function GifCard({ card, width, height }: { card: Card; width: number; height: number }) {
	const style = styles()
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={card.label}
			onPress={card.press}
			style={({ pressed }) => [style.gif, { width, height }, pressed && { opacity: 0.8 }]}
		>
			{card.src && <Image source={{ uri: card.src }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />}
			{card.tile && <View style={[StyleSheet.absoluteFill, style.shade]} />}
			{card.tile && (
				<View style={style.tileName}>
					{card.star && <Icon name="StarIcon" fallback="★" />}
					<Design.Text variant="body-md/semibold" color="text-default" style={{ color: '#ffffff' }}>
						{card.label}
					</Design.Text>
				</View>
			)}
		</Pressable>
	)
})

const Gifs = memo(function Gifs({ query, setQuery, width }: { query: string; setQuery(query: string): void; width: number }) {
	const style = styles()
	const [view, setView] = useState<{ title: string; key: string }>()

	useEffect(() => {
		if (!query) return
		const timer = setTimeout(() => {
			const key = `search:${query}`
			loadGifs(key, '/gifs/search', { q: query })
			setView({ title: query, key })
		}, 250)
		return () => clearTimeout(timer)
	}, [query])

	const saved = lib.stores.storeNamed('UserSettingsProtoStore')?.frecencyWithoutFetchingLatest?.favoriteGifs?.gifs
	const results = view && view.key !== 'favorites' ? gifs.get(view.key) : undefined

	const cards = useMemo((): Card[] => {
		const favorites: Gif[] = Object.entries((saved ?? {}) as Record<string, any>)
			.sort(([, a], [, b]) => (b.order ?? 0) - (a.order ?? 0))
			.map(([url, gif]) => ({ url, src: gif.src, width: gif.width, height: gif.height, format: gif.format }))
		if (view)
			return (view.key === 'favorites' ? favorites : results ?? []).map((gif, index) => ({
				key: `${gif.url}:${index}`,
				label: 'GIF',
				src: preview(gif.src),
				ratio: gif.width && gif.height ? gif.width / gif.height : 1,
				press: () => send(input => input.handleSelectGIF(gif)),
			}))
		return [
			{
				key: 'favorites',
				label: 'Favorites',
				src: favorites[0] && preview(favorites[0].src),
				tile: true,
				star: true,
				press: () => setView({ title: 'Favorites', key: 'favorites' }),
			},
			...(tiles ?? []).map((found, index) => ({
				key: `${found.name}:${index}`,
				label: found.name,
				src: found.src,
				tile: true,
				press: () => {
					if (!found.trending) return setQuery(found.name)
					loadGifs('trending', '/gifs/trending-gifs', {})
					setView({ title: found.name, key: 'trending' })
				},
			})),
		]
	}, [view, saved, results, tiles])

	const rows = useMemo(() => {
		const list: Card[][] = []
		for (let index = 0; index < cards.length; index += 2) list.push(cards.slice(index, index + 2))
		return list
	}, [cards])

	return (
		<FlatList
			data={rows}
			keyExtractor={row => row[0]!.key}
			renderItem={({ item }) => {
				const sum = item.reduce((total, card) => total + (card.ratio ?? 0), 0)
				const height = item.every(card => card.ratio)
					? Math.min((width * 2 + GIF_GAP - GIF_GAP * (item.length - 1)) / sum, GIF_MAX_HEIGHT)
					: GIF_HEIGHT
				return (
					<View style={style.gifRow}>
						{item.map(card => (
							<GifCard key={card.key} card={card} width={card.ratio ? card.ratio * height : width} height={height} />
						))}
					</View>
				)
			}}
			contentContainerStyle={style.gifs}
			ListHeaderComponent={
				view && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Back"
						onPress={() => {
							setQuery('')
							setView(undefined)
						}}
						style={style.back}
					>
						<Icon name="ArrowSmallLeftIcon" fallback="‹" />
						<Design.Text variant="body-sm/semibold" color="text-default">
							{view.title}
						</Design.Text>
					</Pressable>
				)
			}
			keyboardShouldPersistTaps="handled"
			initialNumToRender={6}
			maxToRenderPerBatch={4}
			windowSize={3}
			removeClippedSubviews
		/>
	)
})

function Popup({ channelId, anchor }: Shown) {
	const style = styles()
	const window = useWindowDimensions()
	const insets = ReactNativeSafeAreaContext.useSafeAreaInsets()
	const grow = useRef(new Animated.Value(0)).current
	const root = useRef<View>(null)
	const [frame, setFrame] = useState<{ y: number; height: number }>()
	const [top, setTop] = useState<number>()
	const [keyboard, setKeyboard] = useState<number>()
	const [waiting, setWaiting] = useState(() => Keyboard.isVisible())
	const [tab, setTab] = useState<Tab>('emoji')
	const [query, setQuery] = useState('')
	const [focused, setFocused] = useState(false)
	const channel = lib.stores.ChannelStore().getChannel(channelId)

	const measure = () => {
		root.current?.measureInWindow((_x, y, _width, height) => setFrame({ y, height }))
		anchor.measureInWindow((_x, y) => setTop(y))
	}

	useEffect(() => {
		let later: ReturnType<typeof setTimeout> | undefined
		const settle = () => {
			measure()
			clearTimeout(later)
			later = setTimeout(measure, 300)
		}
		const opened = Keyboard.addListener('keyboardDidShow', event => {
			setKeyboard(event.endCoordinates.screenY)
			settle()
		})
		const hidden = Keyboard.addListener('keyboardDidHide', () => {
			setKeyboard(undefined)
			setWaiting(false)
			settle()
		})
		const fallback = setTimeout(() => setWaiting(false), 400)
		const back = BackHandler.addEventListener('hardwareBackPress', () => {
			close()
			return true
		})
		return () => {
			clearTimeout(later)
			clearTimeout(fallback)
			opened.remove()
			hidden.remove()
			back.remove()
		}
	}, [])

	const visible = !waiting && top !== undefined && !!frame
	useEffect(() => {
		if (visible) Animated.timing(grow, { toValue: 1, duration: 120, useNativeDriver: true }).start()
	}, [visible])

	if (!channel) return null

	const edge = Math.min(top ?? 0, keyboard ?? Infinity)
	const height = frame ? Math.max(Math.min(HEIGHT, edge - GAP * 2 - Math.max(frame.y, insets.top)), 0) : 0
	const width = Math.min(window.width - GAP * 2, MAX_WIDTH)
	const columns = tab === 'sticker' ? 4 : 8
	const size = Math.floor((width - RAIL - PADDING) / columns)
	const change = (next: Tab) => {
		setTab(next)
		setQuery('')
	}

	return (
		<View ref={root} onLayout={measure} style={StyleSheet.absoluteFill} pointerEvents="box-none">
			<Pressable accessibilityLabel="Close picker" onPress={close} style={StyleSheet.absoluteFill} />
			{visible && frame && (
				<AnimatedView
					style={[
						style.panel,
						{
							bottom: frame.y + frame.height - edge + GAP,
							width,
							height,
							opacity: grow,
							transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
						},
					]}
				>
					<View style={style.tabs} accessibilityRole="tablist">
						{TABS.map(([key, label]) => (
							<Pressable
								key={key}
								accessibilityRole="tab"
								accessibilityLabel={label}
								accessibilityState={{ selected: tab === key }}
								onPress={() => change(key)}
								style={({ pressed }) => [style.tab, tab === key ? style.tabOn : pressed && style.pressed]}
							>
								<Design.Text variant="body-md/semibold" color={tab === key ? 'text-default' : 'text-muted'}>
									{label}
								</Design.Text>
							</Pressable>
						))}
					</View>
					<View style={style.searchRow}>
						<View style={[style.search, focused && style.searchOn]}>
							<Icon name="MagnifyingGlassIcon" fallback="⌕" />
							<TextInput
								value={query}
								onChangeText={setQuery}
								onFocus={() => setFocused(true)}
								onBlur={() => setFocused(false)}
								placeholder={HINTS[tab]}
								placeholderTextColor={MUTED}
								returnKeyType="search"
								style={style.input}
							/>
						</View>
					</View>
					{tab === 'gif' ? (
						<Gifs query={query} setQuery={setQuery} width={Math.floor((width - 2 - 24 - 8) / 2)} />
					) : tab === 'sticker' ? (
						<Stickers channel={channel} query={query} size={size} />
					) : (
						<Emojis channel={channel} query={query} size={size} />
					)}
				</AnimatedView>
			)}
		</View>
	)
}

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
	state = { failed: false }

	static getDerivedStateFromError() {
		return { failed: true }
	}

	componentDidCatch(error: unknown) {
		report?.(`PC Picker closed after an error: ${getErrorStack(error)}`)
		close()
	}

	render() {
		return this.state.failed ? null : this.props.children
	}
}

function Layer() {
	const [, update] = useReducer((count: number) => count + 1, 0)

	useEffect(() => {
		listeners.add(update)
		return () => {
			listeners.delete(update)
		}
	}, [])

	if (!shown) return null
	return (
		<Guard key={shown.key}>
			<Popup {...shown} />
		</Guard>
	)
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		let unpatch: (() => void) | undefined
		report = error => plugin.reportError(error)
		const host = (rendered: unknown) => (
			<>
				{rendered}
				<Layer />
			</>
		)

		cleanup(
			lib.dmrow.onModule(BUTTON, module => {
				if (unpatch || typeof module?.default?.type !== 'function') return
				cleanup(
					afterJSX(module.default, (element: any) => {
						const { active, onPress } = element.props
						if (active) return element
						const anchor: { current: Anchor | null } = { current: null }
						return { ...element, props: { ...element.props, anchor, onPress: (arg: unknown) => open(anchor.current) || onPress?.(arg) } }
					}),
				)
				unpatch = lib.patch.safeInstead(module.default, 'type', function (this: unknown, args: any[], original: any) {
					const [props] = args
					const tree = original(...args)
					const anchor = props?.anchor
					if (!anchor || !isValidElement<any>(tree)) return tree
					const old = tree.props?.ref ?? (tree as any).ref
					return cloneElement(tree, {
						ref: (node: Anchor | null) => {
							anchor.current = node
							if (typeof old === 'function') old(node)
							else if (old) old.current = node
						},
					} as never)
				}) as () => void
			}),
			lib.dmrow.onModule(TOASTS, (module: any) => {
				if (typeof module?.default === 'function') cleanup(after(module, 'default', host))
				else if (typeof module?.default?.type === 'function') cleanup(after(module.default, 'type', host))
			}),
			onFluxEventDispatched<{ channelId?: string }>('CHANNEL_SELECT', payload => {
				if (shown && payload.channelId !== shown.channelId) close()
				return payload
			}),
			() => unpatch?.(),
			close,
			() => {
				report = undefined
				inputs = undefined
				unicodeSections = undefined
				tiles = undefined
				gifs.clear()
				icons.clear()
			},
		)
	},
})
