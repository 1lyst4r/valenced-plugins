// Imports
import { Design } from '@valenced/discord/design'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { useRef } from 'react'
import { Image, Linking, Pressable, ScrollView, View } from 'react-native'
import type { JsonStorage } from '@valenced/json-storage'
import type { ComponentProps, ComponentType, ReactNode } from 'react'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	shortcuts: string[]
	collapsed: boolean
	size: 'small' | 'medium' | 'large'
	side: 'left' | 'right'
}

type Storage = JsonStorage<Settings>

// Variables
let lib: SharedApi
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

// Functions
const serverOf = (id: string) => (id.startsWith(SERVER) ? id.slice(SERVER.length) : undefined)

function exists(id: string) {
	const guildId = serverOf(id)
	return guildId ? !!lib.stores.GuildStore().getGuild(guildId) : !!lib.stores.ChannelStore().getChannel(id)
}

function describe(id: string) {
	const channel = serverOf(id) ? undefined : lib.stores.ChannelStore().getChannel(id)
	const guildId = serverOf(id) ?? channel?.guild_id
	if (guildId) {
		const guild = lib.stores.GuildStore().getGuild(guildId) as any
		const name = channel ? lib.stores.channelName(id) : (guild?.name ?? 'unknown server')
		return { name, round: false, icon: guild?.getIconURL?.(128) as string | undefined }
	}

	const userId = channel?.recipients?.length === 1 ? channel.recipients[0] : undefined
	const user = userId ? (lib.stores.UserStore().getUser(userId) as any) : undefined
	return { name: lib.stores.channelName(id), round: true, icon: user?.getAvatarURL?.(undefined, 128) as string | undefined }
}

function open(id: string) {
	const guildId = serverOf(id)
	if (!guildId) return lib.modules.openChannel(id, lib.stores.ChannelStore().getChannel(id)?.guild_id)
	const router = lib.modules.findByProps<{ transitionToGuild(guildId: string): void }>('transitionToGuild')
	if (router) router.transitionToGuild(guildId)
	else Linking.openURL(`https://discord.com/channels/${guildId}`)
}

function toggleShortcut(storage: Storage, id: string) {
	const { shortcuts } = lib.settings.read(storage, defaults)
	const added = !shortcuts.includes(id)
	lib.settings.write(storage, defaults, {
		shortcuts: added ? [...shortcuts, id] : shortcuts.filter(other => other !== id),
	})
	lib.ui.toast(added ? 'Shortcut added' : 'Shortcut removed')
}

function move(storage: Storage, id: string, step: number) {
	const { shortcuts } = lib.settings.read(storage, defaults)
	const visible = shortcuts.filter(exists)
	const other = visible[visible.indexOf(id) + step]
	if (!other) return
	lib.settings.write(storage, defaults, {
		shortcuts: shortcuts.map(item => (item === id ? other : item === other ? id : item)),
	})
}

function edit(storage: Storage, id: string, name: string) {
	const visible = lib.settings.read(storage, defaults).shortcuts.filter(exists)
	const index = visible.indexOf(id)
	lib.ui.alert('shortcut', name, 'Move or remove this shortcut.', [
		...(index < visible.length - 1 ? [{ text: 'Move up', onPress: () => move(storage, id, 1) }] : []),
		...(index > 0 ? [{ text: 'Move down', onPress: () => move(storage, id, -1) }] : []),
		{ text: 'Remove', variant: 'destructive' as const, onPress: () => toggleShortcut(storage, id) },
		{ text: 'Cancel' },
	])
}

function unreadOf(id: string) {
	const guildId = serverOf(id)
	const key = guildId ?? id
	const state = lib.stores.storeNamed(guildId ? 'GuildReadStateStore' : 'ReadStateStore')
	const settings = lib.stores.storeNamed('UserGuildSettingsStore')
	const muted = guildId
		? settings?.isMuted?.(guildId)
		: settings?.isChannelMuted?.(lib.stores.ChannelStore().getChannel(id)?.guild_id, id)
	return {
		mentions: (state?.getMentionCount?.(key) ?? 0) as number,
		unread: !muted && !!state?.hasUnread?.(key),
	}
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
				<Design.Text variant="body-xs/semibold" style={{ color: '#ffffff' }}>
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
					<Design.Text variant="body-md/semibold" style={{ color: '#ffffff' }}>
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
	lib.youbar.useStores(UNREAD_STORES)
	const height = lib.youbar.useBarHeight()
	const list = useRef<ScrollView>(null)
	const settings = lib.settings.read(storage, defaults)
	const { collapsed } = settings
	const size = SIZES[settings.size] ?? SIZES.medium
	const shortcuts = settings.shortcuts.filter(exists)
	if (!shortcuts.length) return null

	const Chevron = lookupGeneratedIconComponent(
		(collapsed ? 'ChevronSmallDownIcon' : 'ChevronSmallUpIcon') as never,
	) as ComponentType<any> | undefined
	const toggle = () => lib.settings.write(storage, defaults, { collapsed: !collapsed })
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

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		const chatRow = (channelId: string) => ({
			label: lib.settings.read(jsonStorage, defaults).shortcuts.includes(channelId)
				? 'Remove Chat Shortcut'
				: 'Add Chat Shortcut',
			icon: 'PinIcon',
			onPress: () => toggleShortcut(jsonStorage, channelId),
		})
		cleanup(
			lib.youbar.addToYouBar('chat-shortcuts', <Shortcuts key="shortcuts" storage={jsonStorage} />),
			lib.guildmenu.addGuildMenuItem('server-shortcut', guildId => {
				const exists = lib.settings.read(jsonStorage, defaults).shortcuts.includes(SERVER + guildId)
				return {
					label: exists ? 'Remove Server Shortcut' : 'Add Server Shortcut',
					IconComponent: lookupGeneratedIconComponent('PinIcon' as never) ?? undefined,
					action: () => toggleShortcut(jsonStorage, SERVER + guildId),
				}
			}),
			lib.sheet.addMessageActions(
				({ channel }) => [chatRow(channel.id)],
				error => plugin.reportError(error),
			),
			lib.channelsheet.addChannelActions(
				channel => [chatRow(channel.id)],
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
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
					{Object.values(lib.stores.GuildStore().getGuilds()).map(guild => (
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
	)(props),
})
