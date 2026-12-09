// Imports
import { Design } from '@valenced/discord/design'
import { getModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { instead } from '@valenced/patcher'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { Linking, ScrollView } from 'react-native'
import { read, settingsPage, write } from '../../shared/settings'
import { addMessageActions } from '../../shared/sheet'
import { ChannelStore, channelName, GuildStore, UserStore } from '../../shared/stores'
import { alert, toast } from '../../shared/ui'
import type { ComponentProps, ComponentType, ReactNode } from 'react'

// Types
interface Settings {
	shortcuts: string[]
	collapsed: boolean
}

// Variables
const defaults: Settings = { shortcuts: [], collapsed: false }
const YOU_BAR = 'modules/main_tabs_v2/native/you_bar/YouBar.tsx'

// Functions
function iconOf(channelId: string): string | undefined {
	const channel = ChannelStore().getChannel(channelId)
	if (!channel) return
	const guild = channel.guild_id ? (GuildStore().getGuild(channel.guild_id) as any) : undefined
	if (channel.guild_id) return guild?.getIconURL?.(64) ?? undefined
	const user = channel.recipients?.[0] ? (UserStore().getUser(channel.recipients[0]) as any) : undefined
	return user?.getAvatarURL?.(undefined, 64) ?? undefined
}

const initials = (channelId: string) =>
	channelName(channelId)
		.replace(/^#|^DM with /, '')
		.slice(0, 2)

function open(channelId: string) {
	const guildId = ChannelStore().getChannel(channelId)?.guild_id ?? '@me'
	Linking.openURL(`https://discord.com/channels/${guildId}/${channelId}`)
}

function Bar({ storage }: { storage: any }) {
	const { Button, ImageButton, Stack } = Design
	const IconButton = Design.IconButton as ComponentType<
		Omit<ComponentProps<typeof Design.IconButton>, 'icon'> & { icon: ReactNode }
	>
	storage.use()
	const { shortcuts, collapsed } = read(storage, defaults)
	if (!shortcuts.length) return null

	const Chevron = lookupGeneratedIconComponent(
		(collapsed ? 'ChevronSmallUpIcon' : 'ChevronSmallDownIcon') as never,
	) as ComponentType<any> | undefined
	const toggle = () => write(storage, defaults, { collapsed: !collapsed })
	const toggleLabel = collapsed ? 'Show chat shortcuts' : 'Hide chat shortcuts'
	const remove = (id: string) =>
		alert('ported-shortcut', channelName(id), 'Remove this shortcut?', [
			{
				text: 'Remove',
				variant: 'destructive',
				onPress: () => {
					write(storage, defaults, { shortcuts: shortcuts.filter(other => other !== id) })
				},
			},
			{ text: 'Keep' },
		])

	return (
		<Stack direction="horizontal" align="center" spacing={8} style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
			{Chevron ? (
				<IconButton
					size="sm"
					variant="tertiary"
					icon={<Chevron size="xs" />}
					accessibilityLabel={toggleLabel}
					onPress={toggle}
				/>
			) : (
				<Button size="sm" variant="tertiary" text={collapsed ? 'Show' : 'Hide'} accessibilityLabel={toggleLabel} onPress={toggle} />
			)}
			{!collapsed && (
				<ScrollView horizontal showsHorizontalScrollIndicator={false}>
					<Stack direction="horizontal" align="center" spacing={8}>
						{shortcuts.map(id => {
							const icon = iconOf(id)
							const props = {
								size: 'sm' as const,
								variant: 'tertiary' as const,
								accessibilityLabel: channelName(id),
								onPress: () => open(id),
								onLongPress: () => remove(id),
							}
							return icon ? (
								<ImageButton key={id} {...props} image={{ uri: icon }} />
							) : (
								<Button key={id} {...props} variant="secondary" text={initials(id)} />
							)
						})}
					</Stack>
				</ScrollView>
			)}
		</Stack>
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		let unpatch: (() => void) | undefined

		cleanup(
			getModuleWithImportedPath<any>(YOU_BAR, module => {
				const memo = typeof module?.default?.type === 'function'
				if (!memo && typeof module?.default !== 'function') {
					plugin.reportError('The You bar was not found on this Discord version.')
					return
				}
				unpatch = instead(memo ? module.default : module, memo ? 'type' : 'default', function (this: unknown, args: any[], original: any) {
					const tree: ReactNode = Reflect.apply(original, this, args)
					if (tree == null) return tree
					const { Stack } = Design
					return (
						<Stack collapsable={false} pointerEvents="box-none" spacing={0}>
							<Bar storage={jsonStorage} />
							{tree}
						</Stack>
					)
				})
			}),
			() => unpatch?.(),
			addMessageActions(
				({ channel }) => {
					const { shortcuts } = read(jsonStorage, defaults)
					const exists = shortcuts.includes(channel.id)
					return [
						{
							label: exists ? 'Remove Chat Shortcut' : 'Add Chat Shortcut',
							icon: 'PinIcon',
							onPress() {
								write(jsonStorage, defaults, {
									shortcuts: exists
										? shortcuts.filter(id => id !== channel.id)
										: [...shortcuts, channel.id],
								})
								toast(exists ? 'Shortcut removed' : 'Shortcut added')
							},
						},
					]
				},
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'note', text: 'Long-press any message in a chat to add that chat. Shortcuts sit above the bar with your name. Hold one to remove it.' },
		{ type: 'switch', key: 'collapsed', label: 'Start collapsed' },
	]),
})
