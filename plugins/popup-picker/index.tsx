// Imports
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { lookupModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { ReactNativeSafeAreaContext } from '@valenced/externals/react-native-safe-area-context'
import { after } from '@valenced/patcher'
import { getErrorStack } from '@valenced/utils/error'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { cloneElement, Component, isValidElement, useEffect, useReducer, useRef, useState } from 'react'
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
import { onModule } from '../../shared/dmrow'
import { findByProps } from '../../shared/modules'
import { safeInstead } from '../../shared/patch'
import { ChannelStore, GuildStore, SelectedChannelStore, storeNamed, UserStore } from '../../shared/stores'
import type { Channel } from '../../shared/stores'
import { toast } from '../../shared/ui'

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

interface Emoji {
	id?: string
	name: string
	uniqueName?: string
	guildId?: string
	animated?: boolean
}

interface Sticker {
	id: string
	name: string
	tags?: string
	format_type: number
	guild_id?: string
}

interface Gif {
	url: string
	src: string
	gifSrc?: string
	width: number
	height: number
	format?: number
}

interface Tile {
	type: number | string
	name: string
	src: string
}

interface Item {
	key: string
	image?: { uri: string } | number
	label: string
	from?: string
	locked: boolean
	popular?: boolean
	pick(): void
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
type GifView = 'tiles' | 'favorites' | 'results'

// Variables
const BUTTON = 'modules/chat_input/native/accessories/ChatInputExpressionButton.tsx'
const TOASTS = 'modules/toast/native/AppToastContainer.tsx'
const EMOJI_PICKER = 'modules/emoji_picker/EmojiPickerUtils.tsx'
const EMOJI_TEXT = 'modules/emojis/utils/getEmojiText.tsx'
const EMOJI_UTILS = 'utils/EmojiUtils.tsx'
const UNICODE = 'modules/emojis/UnicodeEmojis.tsx'
const STICKERS = 'modules/stickers/native/StickersUtils.tsx'
const SENDABLE = 'modules/stickers/StickerSendability.tsx'
const GIF_ACTIONS = 'actions/GIFPickerActionCreators.tsx'
const CHAT = 3
const HEIGHT = 460
const MIN_HEIGHT = 200
const GAP = 8
const RAIL = 48
const HEAD = 32
const PADDING = 20
const GIF_HEIGHT = 110
const NEW = '#248046'
const POPULAR = '#e8743b'
const MUTED = '#949ba4'
const TABS: [Tab, string][] = [
	['gif', 'GIFs'],
	['sticker', 'Stickers'],
	['emoji', 'Emoji'],
]
const HINTS: Record<Tab, string> = { gif: 'Search Tenor', sticker: 'Find stickers', emoji: 'Find the perfect emoji' }
const AnimatedView = Animated.View
const listeners = new Set<() => void>()
let shown: Shown | undefined
let report: ((error: string) => void) | undefined
let useStyles: (() => Record<string, any>) | undefined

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
	findByProps<{ getBestActiveInputForChannelId(id: string): ChatInput | undefined }>(
		'getBestActiveInputForChannelId',
	)?.getBestActiveInputForChannelId(channelId)

function send(channelId: string, use: (input: ChatInput) => void) {
	const input = chatInput(channelId)
	if (input) use(input)
	else toast("Couldn't find the chat box")
	close()
}

function open(anchor: Anchor | null) {
	const channelId = SelectedChannelStore().getChannelId()
	if (!anchor?.measureInWindow || !channelId || !chatInput(channelId)) return false
	if (shown) close()
	else {
		Keyboard.dismiss()
		shown = { key: Date.now(), channelId, anchor }
		refresh()
	}
	return true
}

function chunk<T>(list: T[], size: number) {
	const rows: T[][] = []
	for (let index = 0; index < list.length; index += size) rows.push(list.slice(index, index + size))
	return rows
}

function still(gif: { src: string; gifSrc?: string }) {
	const src = gif.gifSrc ?? gif.src
	return /\.(mp4|webm)(\?|$)/.test(src) ? src.replace('AAAPo/', 'AAAAC/').replace(/\.(mp4|webm)/, '.gif') : src
}

function guildIcon(guildId: string, style: Record<string, any>) {
	const guild = GuildStore().getGuild(guildId) as { name?: string; icon?: string } | undefined
	if (guild?.icon) return <Image source={{ uri: `https://cdn.discordapp.com/icons/${guildId}/${guild.icon}.png?size=64` }} style={style.guild} />
	const letters = (guild?.name ?? '?').split(/\s+/).map(word => word[0]).join('').slice(0, 3)
	return (
		<View style={style.guild}>
			<Design.Text variant="text-xs/bold" color="text-default">
				{letters}
			</Design.Text>
		</View>
	)
}

function Icon({ name, fallback }: { name: string; fallback: string }) {
	const Found = lookupGeneratedIconComponent(name as never) as any
	if (Found) return <Found size="xs" />
	return (
		<Design.Text variant="text-sm/bold" color="text-muted">
			{fallback}
		</Design.Text>
	)
}

function styles() {
	useStyles ??= Design.createStyles({
		panel: {
			position: 'absolute',
			left: GAP,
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
		rail: { width: RAIL, backgroundColor: color('BACKGROUND_BASE_LOWER', '#202125') },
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
		gifRow: { flexDirection: 'row', gap: 8 },
		gif: {
			flex: 1,
			height: GIF_HEIGHT,
			borderRadius: 8,
			overflow: 'hidden',
			alignItems: 'center',
			justifyContent: 'center',
			backgroundColor: color('BACKGROUND_MOD_STRONG', '#34353b'),
		},
		shade: { backgroundColor: 'rgba(0, 0, 0, 0.45)' },
		back: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 4 },
	}) as () => Record<string, any>
	return useStyles!()
}

function Cell({ item, size, inspect }: { item: Item; size: number; inspect(item: Item): void }) {
	const style = styles()
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={item.label}
			accessibilityState={{ disabled: item.locked }}
			onPress={() => (item.locked ? toast("You can't use this here") : item.pick())}
			onLongPress={() => inspect(item)}
			style={({ pressed }) => [style.cell, { width: size, height: size }, pressed && style.pressed, item.locked && style.locked]}
		>
			{item.image ? (
				<Image source={item.image} style={{ width: size - 8, height: size - 8 }} resizeMode="contain" />
			) : (
				<Design.Text variant="text-xs/medium" color="text-muted" numberOfLines={2}>
					{item.label}
				</Design.Text>
			)}
		</Pressable>
	)
}

function Footer({ item }: { item?: Item }) {
	const style = styles()
	if (!item) return <View style={style.footer} />
	return (
		<View style={style.footer}>
			{item.image && <Image source={item.image} style={{ width: 32, height: 32 }} resizeMode="contain" />}
			<View style={style.names}>
				<Design.Text variant="text-md/bold" color="text-default" numberOfLines={1}>
					{item.label}
				</Design.Text>
				{item.from && (
					<Design.Text variant="text-xs/medium" color="text-muted" numberOfLines={1}>
						from {item.from}
					</Design.Text>
				)}
			</View>
			{item.popular && (
				<View style={style.popular}>
					<Icon name="FireIcon" fallback="" />
					<Design.Text variant="text-xs/bold" color="text-default" style={{ color: '#ffffff' }}>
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
	const shownItem = inspected ?? sections.find(section => section.items.length)?.items[0]

	const toggle = (key: string) =>
		setClosed(keys => (keys.includes(key) ? keys.filter(other => other !== key) : [...keys, key]))

	const render = ({ item: row }: { item: Row }) => {
		const section = sections[row.section]
		if (row.kind === 'head') {
			const isClosed = closed.includes(section.key)
			return (
				<Pressable
					accessibilityRole="button"
					accessibilityState={{ expanded: !isClosed }}
					onPress={() => toggle(section.key)}
					style={style.head}
				>
					{section.icon}
					<Design.Text variant="text-sm/semibold" color="text-muted" numberOfLines={1} style={{ flexShrink: 1 }}>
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
					<Design.Text variant="text-xxs/bold" color="text-default" style={{ color: '#ffffff' }}>
						✦ NEW
					</Design.Text>
				</View>
			</View>
		)
	}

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
					getItemLayout={(_, index) => ({ length: rows[index].height, offset: rows[index].offset, index })}
					stickyHeaderIndices={rows.flatMap((row, index) => (row.kind === 'head' ? [index] : []))}
					keyboardShouldPersistTaps="handled"
					initialNumToRender={12}
					windowSize={7}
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
			<Footer item={shownItem} />
		</>
	)
}

function Emojis({ channel, query, size }: { channel: Channel; query: string; size: number }) {
	const style = styles()
	const picker = load(EMOJI_PICKER)
	const unicode = load(UNICODE)?.default
	const url = load(EMOJI_UTILS)?.getEmojiUrl
	const text = load(EMOJI_TEXT)?.default
	const store = storeNamed('EmojiStore')
	const categories: any[] = picker.useEmojiCategories(CHAT, channel) ?? []
	const guildId = channel.guild_id ?? undefined
	const guildName = (id?: string) => (id ? (GuildStore().getGuild(id) as { name?: string } | undefined)?.name : undefined)

	const item = (emoji: Emoji, locked: boolean, popular?: boolean): Item => {
		const source = url(emoji, 48)
		return {
			key: emoji.id ?? emoji.uniqueName ?? emoji.name,
			image: typeof source === 'string' ? { uri: source } : source,
			label: `:${emoji.uniqueName ?? emoji.name}:`,
			from: guildName(emoji.guildId),
			locked,
			popular,
			pick: () => send(channel.id, input => input.insertText(text(emoji), null, true)),
		}
	}

	if (query) {
		const found = store.searchWithoutFetchingLatest({ channel, query, count: 80, intention: CHAT })
		const items = [
			...(found?.unlocked ?? []).map((emoji: Emoji) => item(emoji, false)),
			...(found?.locked ?? []).map((emoji: Emoji) => item(emoji, true)),
		]
		return <Grid key="search" sections={[{ key: 'search', title: '', icon: null, items }]} columns={8} size={size} rail={false} />
	}

	const sections: Section[] = []
	for (const category of categories) {
		const disabled: Set<unknown> | undefined = category.emojisDisabled
		const hidden: Set<unknown> | undefined = category.emojisHidden
		const locked = (emoji: Emoji) => !!category.isNitroLocked || !!disabled?.has(emoji.id) || !!disabled?.has(emoji)
		const visible = (emoji: Emoji) => !hidden?.has(emoji.id)

		if (category.type === 'TOP_GUILD_EMOJI') {
			const fresh = new Set<string | undefined>(
				(store.getDisambiguatedEmojiContext(guildId).getNewlyAddedEmojiForGuild(guildId) ?? []).map((emoji: Emoji) => emoji.id),
			)
			const emojis: Emoji[] = category.emojis ?? []
			sections.push({
				key: 'top',
				title: picker.getStringForEmojiCategory(category.type, guildName(guildId)),
				icon: <Icon name="TrophyIcon" fallback="★" />,
				items: emojis.filter(emoji => !fresh.has(emoji.id)).map(emoji => item(emoji, locked(emoji), true)),
				fresh: emojis.filter(emoji => fresh.has(emoji.id)).map(emoji => item(emoji, locked(emoji))),
			})
		} else if (category.type === 'RECENT' || category.type === 'FAVORITES') {
			const recent = category.type === 'RECENT'
			sections.push({
				key: category.type,
				title: picker.getStringForEmojiCategory(category.type),
				icon: recent ? <Icon name="ClockIcon" fallback="◷" /> : <Icon name="StarIcon" fallback="☆" />,
				items: (category.emojis ?? []).filter(visible).map((emoji: Emoji) => item(emoji, locked(emoji))),
			})
		} else if (category.type === 'GUILD' && category.guild) {
			sections.push({
				key: category.guild.id,
				title: category.guild.name,
				icon: guildIcon(category.guild.id, style),
				items: (category.emojis ?? []).filter(visible).map((emoji: Emoji) => item(emoji, locked(emoji))),
			})
		} else if (category.type === 'UNICODE' && unicode) {
			const items = (unicode.getByCategory(category.id) ?? []).map((emoji: Emoji) => item(emoji, false))
			if (!items.length) continue
			sections.push({
				key: category.id,
				title: picker.getStringForEmojiCategory(category.id),
				icon: <Image source={items[0].image} style={{ width: 22, height: 22 }} />,
				items,
			})
		}
	}

	return <Grid key="all" sections={sections.filter(section => section.items.length || section.fresh?.length)} columns={8} size={size} rail />
}

function Stickers({ channel, query, size }: { channel: Channel; query: string; size: number }) {
	const style = styles()
	const categories: any[] = load(STICKERS).useStickerCategories(channel) ?? []
	const sendable = load(SENDABLE)?.isSendableSticker
	const user = UserStore().getCurrentUser()

	const item = (sticker: Sticker, nitroLocked: boolean): Item => ({
		key: sticker.id,
		image:
			sticker.format_type === 3
				? undefined
				: { uri: `https://media.discordapp.net/stickers/${sticker.id}.${sticker.format_type === 4 ? 'gif' : 'png'}?size=160` },
		label: sticker.name,
		from: sticker.guild_id ? (GuildStore().getGuild(sticker.guild_id) as { name?: string } | undefined)?.name : undefined,
		locked: nitroLocked || (sendable ? !sendable(sticker, user, channel) : false),
		pick: () =>
			send(channel.id, input => {
				if (input.handleSelectSticker(sticker)) input.setText('')
			}),
	})

	if (query) {
		const needle = query.toLowerCase()
		const seen = new Set<string>()
		const items = categories
			.flatMap(category => (category.stickers ?? []).map((sticker: Sticker) => item(sticker, !!category.isNitroLocked)))
			.filter(found => {
				if (seen.has(found.key) || !found.label.toLowerCase().includes(needle)) return false
				seen.add(found.key)
				return true
			})
		return <Grid key="search" sections={[{ key: 'search', title: '', icon: null, items }]} columns={4} size={size} rail={false} />
	}

	const sections: Section[] = categories
		.filter(category => category.stickers?.length)
		.map(category => {
			const items = category.stickers.map((sticker: Sticker) => item(sticker, !!category.isNitroLocked))
			const guild = category.type === 'GUILD'
			const title = category.type === 'FAVORITE' ? 'Favorites' : category.type === 'RECENT' ? 'Frequently used' : category.name ?? ''
			const icon =
				category.type === 'FAVORITE' ? (
					<Icon name="StarIcon" fallback="☆" />
				) : category.type === 'RECENT' ? (
					<Icon name="ClockIcon" fallback="◷" />
				) : guild ? (
					guildIcon(category.id, style)
				) : (
					<Image source={items[0].image} style={{ width: 26, height: 26 }} />
				)
			return { key: `${category.type}:${category.id ?? title}`, title, icon, items }
		})

	return <Grid key="all" sections={sections} columns={4} size={size} rail />
}

function Gifs({ channelId, query, setQuery }: { channelId: string; query: string; setQuery(query: string): void }) {
	const style = styles()
	const store = storeNamed('GIFPickerViewStore')
	const actions = load(GIF_ACTIONS)
	const [view, setView] = useState<GifView>('tiles')
	const [title, setTitle] = useState('')
	const [, update] = useReducer((count: number) => count + 1, 0)

	useEffect(() => {
		store?.addChangeListener(update)
		if (!store?.getTrendingCategories()?.length) actions?.fetchTrending()
		return () => store?.removeChangeListener(update)
	}, [])

	useEffect(() => {
		if (!query) return
		actions?.search(query)
		setTitle(query)
		setView('results')
	}, [query])

	const pick = (gif: Gif) => send(channelId, input => input.handleSelectGIF(gif))
	const back = () => {
		setQuery('')
		setView('tiles')
	}
	const saved = storeNamed('UserSettingsProtoStore')?.frecencyWithoutFetchingLatest?.favoriteGifs?.gifs ?? {}
	const favorites: (Gif & { order?: number })[] = Object.entries(saved as Record<string, any>)
		.map(([url, gif]) => ({ url, src: gif.src, width: gif.width, height: gif.height, format: gif.format, order: gif.order }))
		.sort((a, b) => (b.order ?? 0) - (a.order ?? 0))

	const tile = (key: string, label: string, src: string | undefined, onPress: () => void, star?: boolean) => (
		<Pressable key={key} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [style.gif, pressed && { opacity: 0.8 }]}>
			{src && <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
			<View style={[StyleSheet.absoluteFill, style.shade]} />
			<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
				{star && <Icon name="StarIcon" fallback="★" />}
				<Design.Text variant="text-md/bold" color="text-default" style={{ color: '#ffffff' }}>
					{label}
				</Design.Text>
			</View>
		</Pressable>
	)

	const gifs = view === 'favorites' ? favorites : view === 'results' ? ((store?.getResultItems() ?? []) as Gif[]) : []
	const tiles: Tile[] = store?.getTrendingCategories() ?? []
	const trending = tiles.length > 1 && tiles[0].type !== tiles[1].type
	const entries =
		view === 'tiles'
			? [
					tile('favorites', 'Favorites', favorites[0] && still(favorites[0]), () => {
						setTitle('Favorites')
						setView('favorites')
					}, true),
					...tiles.map((found, index) =>
						tile(`${found.name}:${index}`, found.name, still(found), () => {
							if (trending && index === 0) {
								setTitle(found.name)
								actions?.fetchTrendingGIFs(50)
								setView('results')
							} else setQuery(found.name)
						}),
					),
				]
			: gifs.map((gif, index) => (
					<Pressable
						key={`${gif.url}:${index}`}
						accessibilityRole="button"
						accessibilityLabel="GIF"
						onPress={() => pick(gif)}
						style={({ pressed }) => [style.gif, pressed && { opacity: 0.8 }]}
					>
						<Image source={{ uri: still(gif) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
					</Pressable>
				))

	return (
		<ScrollView contentContainerStyle={style.gifs} keyboardShouldPersistTaps="handled">
			{view !== 'tiles' && (
				<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={style.back}>
					<Icon name="ArrowSmallLeftIcon" fallback="‹" />
					<Design.Text variant="text-sm/semibold" color="text-default">
						{title}
					</Design.Text>
				</Pressable>
			)}
			{chunk(entries, 2).map((pair, index) => (
				<View key={index} style={style.gifRow}>
					{pair}
					{pair.length === 1 && <View style={{ flex: 1 }} />}
				</View>
			))}
		</ScrollView>
	)
}

function Popup({ channelId, anchor }: Shown) {
	const style = styles()
	const window = useWindowDimensions()
	const insets = ReactNativeSafeAreaContext.useSafeAreaInsets()
	const grow = useRef(new Animated.Value(0)).current
	const root = useRef<View>(null)
	const [frame, setFrame] = useState<{ y: number; height: number }>()
	const [top, setTop] = useState<number>()
	const [tab, setTab] = useState<Tab>('emoji')
	const [query, setQuery] = useState('')
	const [focused, setFocused] = useState(false)
	const channel = ChannelStore().getChannel(channelId)

	const measure = () => {
		root.current?.measureInWindow((_x, y, _width, height) => setFrame({ y, height }))
		anchor.measureInWindow((_x, y) => setTop(y))
	}

	useEffect(() => {
		const opened = Keyboard.addListener('keyboardDidShow', measure)
		const hidden = Keyboard.addListener('keyboardDidHide', measure)
		const back = BackHandler.addEventListener('hardwareBackPress', () => {
			close()
			return true
		})
		Animated.spring(grow, { toValue: 1, useNativeDriver: true, speed: 40, bounciness: 0 }).start()
		return () => {
			opened.remove()
			hidden.remove()
			back.remove()
		}
	}, [])

	if (!channel) return null

	const height = top === undefined || !frame ? 0 : Math.max(Math.min(HEIGHT, top - Math.max(frame.y, insets.top) - GAP * 2), MIN_HEIGHT)
	const width = window.width - GAP * 2
	const columns = tab === 'sticker' ? 4 : 8
	const size = Math.floor((width - RAIL - PADDING) / columns)
	const change = (next: Tab) => {
		setTab(next)
		setQuery('')
	}

	return (
		<View ref={root} onLayout={measure} style={StyleSheet.absoluteFill} pointerEvents="box-none">
			<Pressable accessibilityLabel="Close picker" onPress={close} style={StyleSheet.absoluteFill} />
			{top !== undefined && frame && <AnimatedView
				style={[
					style.panel,
					{
						bottom: frame.y + frame.height - top + GAP,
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
							<Design.Text variant="text-md/semibold" color={tab === key ? 'text-default' : 'text-muted'}>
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
					<Gifs channelId={channelId} query={query} setQuery={setQuery} />
				) : tab === 'sticker' ? (
					<Stickers channel={channel} query={query} size={size} />
				) : (
					<Emojis channel={channel} query={query} size={size} />
				)}
			</AnimatedView>}
		</View>
	)
}

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
	state = { failed: false }

	static getDerivedStateFromError() {
		return { failed: true }
	}

	componentDidCatch(error: unknown) {
		report?.(`Pop Off! closed after an error: ${getErrorStack(error)}`)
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
	start({ cleanup, plugin }) {
		let unpatch: (() => void) | undefined
		report = error => plugin.reportError(error)
		const host = (rendered: unknown) => (
			<>
				{rendered}
				<Layer />
			</>
		)

		cleanup(
			onModule(BUTTON, module => {
				if (unpatch || typeof module?.default?.type !== 'function') return
				unpatch = safeInstead(module.default, 'type', function (this: unknown, args: any[], original: any) {
					const [props, ...rest] = args
					const anchor = useRef<Anchor | null>(null)
					if (props?.active) return original(...args)

					const press = props?.onPress
					const tree = original({ ...props, onPress: (arg: unknown) => open(anchor.current) || press?.(arg) }, ...rest)
					if (!isValidElement<any>(tree)) return tree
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
			onModule(TOASTS, (module: any) => {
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
			},
		)
	},
})
