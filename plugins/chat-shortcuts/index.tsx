// Imports
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { createFilterGenerator } from '@valenced/modules/finders/filters'
import { after } from '@valenced/patcher'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { cloneElement, isValidElement, useEffect, useRef, useState } from 'react'
import { Image, Linking, Pressable, ScrollView, View } from 'react-native'
import { addChannelActions } from '../../shared/channelsheet'
import { addGuildMenuItem } from '../../shared/guildmenu'
import { findByProps, openChannel } from '../../shared/modules'
import { read, settingsPage, write } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { ChannelStore, channelName, GuildStore, UserStore } from '../../shared/stores'
import { alert, toast } from '../../shared/ui'
import type { JsonStorage } from '@valenced/json-storage'
import type { ComponentProps, ComponentType, ReactNode } from 'react'

// Types
interface Settings {
	shortcuts: string[]
	collapsed: boolean
	size: 'small' | 'medium' | 'large'
	side: 'left' | 'right'
}

type Storage = JsonStorage<Settings>

interface BarHeight {
	useYouBarTotalHeight(extra?: number): number
}

// Variables
const defaults: Settings = { shortcuts: [], collapsed: false, size: 'medium', side: 'right' }
const SERVER = 'guild:'
const SIZES = {
	small: { icon: 40, button: 'md' },
	medium: { icon: 52, button: 'lg' },
	large: { icon: 64, button: 'lg' },
} as const
const GAP = 8
const VISIBLE = 4
const EDGE = 4
const UNREAD_STORES = ['ReadStateStore', 'GuildReadStateStore', 'UserGuildSettingsStore']
let barHeight: BarHeight | null | undefined

// Functions
function useBarHeight() {
	if (barHeight === undefined) barHeight = findByProps<BarHeight>('useYouBarTotalHeight') ?? null
	return barHeight ? barHeight.useYouBarTotalHeight() : 96
}

const serverOf = (id: string) => (id.startsWith(SERVER) ? id.slice(SERVER.length) : undefined)

function exists(id: string) {
	const guildId = serverOf(id)
	return guildId ? !!GuildStore().getGuild(guildId) : !!ChannelStore().getChannel(id)
}

function describe(id: string) {
	const channel = serverOf(id) ? undefined : ChannelStore().getChannel(id)
	const guildId = serverOf(id) ?? channel?.guild_id
	if (guildId) {
		const guild = GuildStore().getGuild(guildId) as any
		const name = channel ? channelName(id) : (guild?.name ?? 'unknown server')
		return { name, round: false, icon: guild?.getIconURL?.(128) as string | undefined }
	}

	const userId = channel?.recipients?.length === 1 ? channel.recipients[0] : undefined
	const user = userId ? (UserStore().getUser(userId) as any) : undefined
	return { name: channelName(id), round: true, icon: user?.getAvatarURL?.(undefined, 128) as string | undefined }
}

function open(id: string) {
	const guildId = serverOf(id)
	if (!guildId) return openChannel(id, ChannelStore().getChannel(id)?.guild_id)
	const router = findByProps<{ transitionToGuild(guildId: string): void }>('transitionToGuild')
	if (router) router.transitionToGuild(guildId)
	else Linking.openURL(`https://discord.com/channels/${guildId}`)
}

function toggleShortcut(storage: Storage, id: string) {
	const { shortcuts } = read(storage, defaults)
	const added = !shortcuts.includes(id)
	write(storage, defaults, {
		shortcuts: added ? [...shortcuts, id] : shortcuts.filter(other => other !== id),
	})
	toast(added ? 'Shortcut added' : 'Shortcut removed')
}

function move(storage: Storage, id: string, step: number) {
	const { shortcuts } = read(storage, defaults)
	const visible = shortcuts.filter(exists)
	const other = visible[visible.indexOf(id) + step]
	if (!other) return
	write(storage, defaults, {
		shortcuts: shortcuts.map(item => (item === id ? other : item === other ? id : item)),
	})
}

function edit(storage: Storage, id: string, name: string) {
	const visible = read(storage, defaults).shortcuts.filter(exists)
	const index = visible.indexOf(id)
	alert('shortcut', name, 'Move or remove this shortcut.', [
		...(index < visible.length - 1 ? [{ text: 'Move up', onPress: () => move(storage, id, 1) }] : []),
		...(index > 0 ? [{ text: 'Move down', onPress: () => move(storage, id, -1) }] : []),
		{ text: 'Remove', variant: 'destructive' as const, onPress: () => toggleShortcut(storage, id) },
		{ text: 'Cancel' },
	])
}

const storeNamed = (name: string) => (Stores as unknown as Record<string, any>)[name]

function unreadOf(id: string) {
	const guildId = serverOf(id)
	const key = guildId ?? id
	const state = storeNamed(guildId ? 'GuildReadStateStore' : 'ReadStateStore')
	const settings = storeNamed('UserGuildSettingsStore')
	const muted = guildId
		? settings?.isMuted?.(guildId)
		: settings?.isChannelMuted?.(ChannelStore().getChannel(id)?.guild_id, id)
	return {
		mentions: (state?.getMentionCount?.(key) ?? 0) as number,
		unread: !muted && !!state?.hasUnread?.(key),
	}
}

function useUnread() {
	const [, setTick] = useState(0)
	useEffect(() => {
		const update = () => setTick(tick => tick + 1)
		const stores = UNREAD_STORES.map(storeNamed).filter(store => store?.addChangeListener)
		for (const store of stores) store.addChangeListener(update)
		return () => {
			for (const store of stores) store.removeChangeListener(update)
		}
	}, [])
}

function Badge({ mentions, unread }: { mentions: number; unread: boolean }) {
	if (mentions)
		return (
			<View
				pointerEvents="none"
				style={{
					position: 'absolute',
					top: -EDGE,
					right: -EDGE,
					minWidth: 20,
					height: 20,
					borderRadius: 10,
					paddingHorizontal: 4,
					alignItems: 'center',
					justifyContent: 'center',
					backgroundColor: '#da373c',
				}}
			>
				<Design.Text variant="text-xs/bold" style={{ color: '#ffffff' }}>
					{mentions > 99 ? '99+' : mentions}
				</Design.Text>
			</View>
		)
	if (!unread) return null
	return (
		<View
			pointerEvents="none"
			style={{
				position: 'absolute',
				top: -2,
				right: -2,
				width: 14,
				height: 14,
				borderRadius: 7,
				borderWidth: 2,
				borderColor: '#1e1f22',
				backgroundColor: '#ffffff',
			}}
		/>
	)
}

function Shortcut({ storage, id, size }: { storage: Storage; id: string; size: number }) {
	const { name, round, icon } = describe(id)
	const shape = { width: size, height: size, borderRadius: round ? size / 2 : Math.round(size * 0.3) }
	const { mentions, unread } = unreadOf(id)
	const status = mentions ? `, ${mentions} unread mentions` : unread ? ', unread' : ''

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={name + status}
			onPress={() => open(id)}
			onLongPress={() => edit(storage, id, name)}
		>
			{icon ? (
				<Image source={{ uri: icon }} style={shape} />
			) : (
				<View style={[shape, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#4e5058' }]}>
					<Design.Text variant="text-md/semibold" style={{ color: '#ffffff' }}>
						{name.replace(/^#|^DM with /, '').slice(0, 2)}
					</Design.Text>
				</View>
			)}
			<Badge mentions={mentions} unread={unread} />
		</Pressable>
	)
}

function Shortcuts({ storage }: { storage: Storage }) {
	const { Button } = Design
	const IconButton = Design.IconButton as ComponentType<
		Omit<ComponentProps<typeof Design.IconButton>, 'icon'> & { icon: ReactNode }
	>
	storage.use()
	useUnread()
	const height = useBarHeight()
	const list = useRef<ScrollView>(null)
	const settings = read(storage, defaults)
	const { collapsed } = settings
	const size = SIZES[settings.size] ?? SIZES.medium
	const shortcuts = settings.shortcuts.filter(exists)
	if (!shortcuts.length) return null

	const Chevron = lookupGeneratedIconComponent(
		(collapsed ? 'ChevronSmallDownIcon' : 'ChevronSmallUpIcon') as never,
	) as ComponentType<any> | undefined
	const toggle = () => write(storage, defaults, { collapsed: !collapsed })
	const label = collapsed ? 'Show chat shortcuts' : 'Hide chat shortcuts'

	return (
		<View
			pointerEvents="box-none"
			style={{ position: 'absolute', [settings.side === 'left' ? 'left' : 'right']: 12, bottom: height + GAP, alignItems: 'center' }}
		>
			{!collapsed && (
				<ScrollView
					ref={list}
					style={{ flexGrow: 0, maxHeight: VISIBLE * (size.icon + GAP) + EDGE }}
					showsVerticalScrollIndicator={false}
					onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
				>
					<View style={{ gap: GAP, paddingTop: EDGE, paddingHorizontal: EDGE, paddingBottom: GAP }}>
						{[...shortcuts].reverse().map(id => (
							<Shortcut key={id} storage={storage} id={id} size={size.icon} />
						))}
					</View>
				</ScrollView>
			)}
			{Chevron ? (
				<IconButton size={size.button} variant="secondary" icon={<Chevron size="md" />} accessibilityLabel={label} onPress={toggle} />
			) : (
				<Button size={size.button} variant="secondary" text={collapsed ? 'Show' : 'Hide'} accessibilityLabel={label} onPress={toggle} />
			)}
		</View>
	)
}

function withShortcuts(tree: unknown, storage: Storage) {
	if (!isValidElement<{ children?: ReactNode }>(tree)) return tree
	return cloneElement(tree, {}, tree.props.children, <Shortcuts key="shortcuts" storage={storage} />)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		const chatRow = (channelId: string) => ({
			label: read(jsonStorage, defaults).shortcuts.includes(channelId)
				? 'Remove Chat Shortcut'
				: 'Add Chat Shortcut',
			icon: 'PinIcon',
			onPress: () => toggleShortcut(jsonStorage, channelId),
		})
		const memoNamed = createFilterGenerator(
			([name]: [string], _id: unknown, exports: any) =>
				typeof exports?.type === 'function' && (exports.type.displayName ?? exports.type.name) === name,
			([name]: [string]) => `1lyst4r.chatShortcuts.memo:${name}`,
		)

		cleanup(
			getModules(memoNamed('YouBarThemed'), (bar: any) => {
				cleanup(after(bar, 'type', (tree: unknown) => withShortcuts(tree, jsonStorage)) as () => void)
			}),
			addGuildMenuItem('server-shortcut', guildId => {
				const exists = read(jsonStorage, defaults).shortcuts.includes(SERVER + guildId)
				return {
					label: exists ? 'Remove Server Shortcut' : 'Add Server Shortcut',
					IconComponent: lookupGeneratedIconComponent('PinIcon' as never) ?? undefined,
					action: () => toggleShortcut(jsonStorage, SERVER + guildId),
				}
			}),
			addMessageActions(
				({ channel }) => [chatRow(channel.id)],
				error => plugin.reportError(error),
			),
			addChannelActions(
				channel => [chatRow(channel.id)],
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage(
		defaults,
		[
			{ type: 'note', text: 'Hold a DM, channel or message to add it, or hold a server in your server list. Hold a shortcut to move or remove it.' },
			{ type: 'switch', key: 'collapsed', label: 'Collapse the shortcuts' },
			{
				type: 'choice',
				key: 'size',
				label: 'Size',
				options: [
					{ label: 'Small', value: 'small' },
					{ label: 'Medium', value: 'medium' },
					{ label: 'Large', value: 'large' },
				],
			},
			{
				type: 'choice',
				key: 'side',
				label: 'Side',
				options: [
					{ label: 'Left', value: 'left' },
					{ label: 'Right', value: 'right' },
				],
			},
		],
		({ storage, values }) => {
			const { TableRowGroup, TableSwitchRow } = Design
			return (
				<TableRowGroup title="Server shortcuts">
					{Object.values(GuildStore().getGuilds()).map(guild => (
						<TableSwitchRow
							key={guild.id}
							label={guild.name}
							value={values.shortcuts.includes(SERVER + guild.id)}
							onValueChange={() => toggleShortcut(storage, SERVER + guild.id)}
						/>
					))}
				</TableRowGroup>
			)
		},
	),
})
