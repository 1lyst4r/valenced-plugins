// Imports
import { instead } from '@valenced/patcher'
import { onModule } from './dmrow'

// Types
export interface MenuItem {
	label: string
	action(): void
}

// Variables
const MENU = 'modules/user_profile/native/UserProfileOverflowMenu.tsx'

// Functions
function groupsIn(node: any, depth = 0): any[][] | undefined {
	if (!node || typeof node !== 'object' || depth > 6) return
	const items = node.props?.items
	if (Array.isArray(items) && Array.isArray(items[0])) return items
	const children = node.props?.children
	for (const child of Array.isArray(children) ? children : [children]) {
		const found = groupsIn(child, depth + 1)
		if (found) return found
	}
}

export function addProfileMenuItem(key: string, make: (userId: string) => MenuItem | null) {
	let unpatch: (() => void) | undefined
	const stop = onModule(MENU, module => {
		if (typeof module?.default !== 'function' || unpatch) return
		unpatch = instead(module, 'default', function (this: unknown, args: any[], original: any) {
			const out = Reflect.apply(original, this, args)
			try {
				const userId = args[0]?.user?.id ?? args[0]?.userId
				const group = typeof userId === 'string' ? groupsIn(out)?.[0] : undefined
				if (!group) return out
				const index = group.findIndex(item => item?.key === key)
				if (index !== -1) group.splice(index, 1)
				const item = make(userId)
				if (item) group.push({ key, ...item })
			} catch {}
			return out
		})
	})

	return () => {
		stop()
		unpatch?.()
	}
}
