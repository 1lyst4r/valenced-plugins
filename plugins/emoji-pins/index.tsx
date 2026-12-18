// Imports
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	pinned: string[]
}

// Variables
let lib: SharedApi
const defaults: Settings = { pinned: [] }
const UTILS = 'modules/emoji_picker/EmojiPickerUtils.tsx'
const MENU_KEY = 'emoji-pin'

// Functions
const isGuild = (category: any) => category?.type === 'GUILD' && category.guild

function reorder(categories: any[], pinned: string[]) {
	const guilds = categories.filter(isGuild)
	const rank = (category: any) => {
		const index = pinned.indexOf(category.guild.id)
		return index < 0 ? pinned.length : index
	}
	const sorted = guilds
		.map((category, index) => ({ category, index }))
		.sort((a, b) => rank(a.category) - rank(b.category) || a.index - b.index)
		.map(entry => entry.category)
	if (sorted.every((category, index) => category === guilds[index])) return categories

	let next = 0
	return categories.map(category => (isGuild(category) ? sorted[next++] : category))
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		const cache = new WeakMap<object, { key: string; result: any[] }>()
		let unpatch: (() => void) | undefined

		const pinItem = (guildId: string) => {
			const { pinned } = lib.settings.read(jsonStorage, defaults)
			const on = pinned.includes(guildId)
			return {
				label: on ? 'Unpin from Emoji Picker' : 'Pin in Emoji Picker',
				IconComponent: lookupGeneratedIconComponent('PinIcon' as never) ?? undefined,
				action: () => {
					const now = lib.settings.read(jsonStorage, defaults).pinned
					lib.settings.write(jsonStorage, defaults, {
						pinned: on ? now.filter(id => id !== guildId) : [...now.filter(id => id !== guildId), guildId],
					})
					lib.ui.toast(on ? 'Unpinned from the emoji picker' : 'Pinned in the emoji picker')
				},
			}
		}

		cleanup(lib.guildmenu.addGuildMenuItem(MENU_KEY, pinItem))

		cleanup(
			lib.dmrow.onModule(UTILS, (module: any) => {
				if (unpatch || typeof module?.useEmojiCategories !== 'function') return
				unpatch = lib.patch.safeInstead(module, 'useEmojiCategories', function (this: unknown, args: any[], original: any) {
					const categories = Reflect.apply(original, this, args)
					if (!Array.isArray(categories)) return categories

					const { pinned } = lib.settings.read(jsonStorage, defaults)
					const key = pinned.join()
					const hit = cache.get(categories)
					if (hit?.key === key) return hit.result
					const result = reorder(categories, pinned)
					cache.set(categories, { key, result })
					return result
				})
			}),
			() => unpatch?.(),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[{ type: 'note', text: 'Pinned servers come first in the emoji picker, in the order you pinned them. You can also hold a server in your server list and choose Pin in Emoji Picker. Reopen the picker after changing this.' }],
		({ storage, values }) => {
			const { TableRowGroup, TableSwitchRow } = Design
			const sorted = (Stores as unknown as Record<string, any>).SortedGuildStore
			const ids: string[] = sorted?.getFlattenedGuildIds?.() ?? Object.keys(lib.stores.GuildStore().getGuilds())
			const order = [...values.pinned, ...ids.filter(id => !values.pinned.includes(id))]

			return (
				<TableRowGroup title="Pin servers">
					{order.map(id => (
						<TableSwitchRow
							key={id}
							label={lib.stores.GuildStore().getGuild(id)?.name ?? id}
							value={values.pinned.includes(id)}
							onValueChange={(on: boolean) => {
								lib.settings.write(storage, defaults, {
									pinned: on ? [...values.pinned, id] : values.pinned.filter(other => other !== id),
								})
							}}
						/>
					))}
				</TableRowGroup>
			)
		},
	)(props),
})
