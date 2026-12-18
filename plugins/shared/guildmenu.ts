// Imports
import { onModule } from './dmrow'
import { safeInstead } from './patch'

// Types
export interface GuildMenuItem {
	label: string
	IconComponent?: unknown
	action(): void
}

// Variables
const MENUS = [
	'modules/guilds_bar/native/utils/getGuildsBarGuildMenuItems.tsx',
	'modules/guilds_bar/native/GuildsBarGuildMenu.tsx',
]

// Functions
export function addGuildMenuItem(key: string, make: (guildId: string) => GuildMenuItem) {
	const patched = new WeakSet<object>()
	const stops: Array<() => void> = []

	for (const path of MENUS)
		stops.push(
			onModule(path, (menu: any) => {
				if (typeof menu?.default !== 'function' || patched.has(menu)) return
				patched.add(menu)
				stops.push(
					safeInstead(menu, 'default', function (args, original) {
						const items = Reflect.apply(original, this, args)
						const guildId = typeof args[0] === 'string' ? args[0] : (args[0]?.guild?.id ?? args[0]?.guildId)
						if (!Array.isArray(items) || typeof guildId !== 'string') return items
						return [...items.filter(item => item?.key !== key), { key, ...make(guildId) }]
					}),
				)
			}),
		)

	return () => {
		for (const stop of stops.splice(0)) stop()
	}
}
