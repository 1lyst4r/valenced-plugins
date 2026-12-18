// Imports
import { Design } from '@valenced/discord/design'
import { onAnyFluxEventDispatched, onFluxEventDispatched } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import type { JsonStorage } from '@valenced/json-storage'
import type { SharedApi } from '../shared'

// Types
interface Settings {
	hidden: string[]
}

type Storage = JsonStorage<Settings>

type Cleanup = () => unknown

// Variables
let lib: SharedApi
const defaults: Settings = { hidden: [] }
const AVATAR_URL = /avatars(?:\/|%2F)(\d{17,20})(?:\/|%2F)|users(?:\/|%2F)(\d{17,20})(?:\/|%2F)avatars(?:\/|%2F)/i
const MESSAGE_EVENTS = /MESSAGE|SEARCH|THREAD|FORUM|MENTION/
const AVATAR_FUNCTIONS = ['getUserAvatarURL', 'getUserAvatarSource', 'getGuildMemberAvatarURLSimple', 'getGuildMemberAvatarSource']
let storage: Storage | undefined
let patched = new WeakSet<object>()

// Functions
const hiddenIds = () => new Set(storage ? lib.settings.read(storage, defaults).hidden : [])
const isHidden = (id: unknown): id is string => typeof id === 'string' && hiddenIds().has(id)

function defaultAvatar(id: string) {
	let index = 0
	try {
		index = Number((BigInt(id) >> BigInt(22)) % BigInt(6))
	} catch {}
	return `https://cdn.discordapp.com/embed/avatars/${index}.png`
}

function hiddenIdIn(url: string) {
	if (!/^https?:\/\/\S+$/.test(url)) return
	const match = AVATAR_URL.exec(url)
	const id = match?.[1] ?? match?.[2]
	return isHidden(id) ? id : undefined
}

function scrub(value: Record<string, unknown>, seen: WeakSet<object>) {
	if (seen.has(value)) return
	seen.add(value)

	for (const [key, item] of Object.entries(value)) {
		if (typeof item === 'string') {
			const id = hiddenIdIn(item)
			if (!id) continue
			value[key] = defaultAvatar(id)
			delete value.placeholder
			delete value.placeholder_version
		} else if (item && typeof item === 'object') {
			const prototype = Object.getPrototypeOf(item)
			if (Array.isArray(item) || !prototype || !Object.getPrototypeOf(prototype))
				scrub(item as Record<string, unknown>, seen)
		}
	}
}

function patchAvatars(target: any, cleanup: (...stops: Cleanup[]) => void) {
	for (const object of [target, target?.default]) {
		if (!object || typeof object !== 'object' || patched.has(object)) continue
		patched.add(object)

		for (const name of AVATAR_FUNCTIONS) {
			if (typeof object[name] !== 'function') continue
			const source = name.endsWith('Source')
			cleanup(
				instead(object, name, function (this: unknown, args: any[], original: any) {
					const id = args[0]?.id ?? args[0]?.userId
					if (!isHidden(id)) return Reflect.apply(original, this, args)
					return source ? { uri: defaultAvatar(id) } : defaultAvatar(id)
				}),
			)
		}
	}
}

function patchUserClass(cleanup: (...stops: Cleanup[]) => void) {
	const prototype = Object.getPrototypeOf(lib.stores.UserStore().getCurrentUser() ?? {})
	if (!prototype || prototype === Object.prototype) return false

	if (typeof prototype.getAvatarURL === 'function')
		cleanup(
			instead(prototype, 'getAvatarURL', function (this: { id?: string }, args: any[], original: any) {
				return isHidden(this.id) ? defaultAvatar(this.id) : Reflect.apply(original, this, args)
			}),
		)
	if (typeof prototype.getAvatarSource === 'function')
		cleanup(
			instead(prototype, 'getAvatarSource', function (this: { id?: string }, args: any[], original: any) {
				return isHidden(this.id) ? { uri: defaultAvatar(this.id) } : Reflect.apply(original, this, args)
			}),
		)
	return true
}

function setHidden(target: Storage, userId: string, hide: boolean) {
	const hidden = lib.settings.read(target, defaults).hidden.filter(id => id !== userId)
	lib.settings.write(target, defaults, { hidden: hide ? [...hidden, userId] : hidden })
	lib.ui.toast(hide ? 'Profile picture hidden' : 'Profile picture shown')
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage }) {
		lib = shared
		storage = jsonStorage
		patched = new WeakSet()

		for (const name of ['getUserAvatarURL', 'getUserAvatarSource'])
			cleanup(getModules(withProps<Record<string, unknown>>(name), module => patchAvatars(module, cleanup)))

		let userPatched = patchUserClass(cleanup)
		cleanup(
			onFluxEventDispatched('CONNECTION_OPEN' as never, payload => {
				setTimeout(() => {
					if (storage && !userPatched) userPatched = patchUserClass(cleanup)
				})
				return payload
			}),
		)

		cleanup(
			() => {
				storage = undefined
			},
			onAnyFluxEventDispatched(payload => {
				const event = payload as unknown as { type: string }
				if (storage && MESSAGE_EVENTS.test(event.type) && lib.settings.read(storage, defaults).hidden.length)
					scrub(payload as unknown as Record<string, unknown>, new WeakSet())
				return payload
			}),
			lib.profilemenu.addProfileMenuItem('hide-avatar', userId => {
				const hidden = isHidden(userId)
				return {
					label: hidden ? 'Show Profile Picture' : 'Hide Profile Picture',
					action: () => setHidden(jsonStorage, userId, !hidden),
				}
			}),
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[
			{
				type: 'note',
				text: "Open someone's profile, tap the three dots menu and pick Hide Profile Picture. They show Discord's default picture instead, even in pictures bots post.",
			},
		],
		({ storage, values }) => {
			const { TableRowGroup, TableSwitchRow } = Design
			if (!values.hidden.length) return null

			return (
				<TableRowGroup title="Hidden profile pictures">
					{values.hidden.map(id => (
						<TableSwitchRow
							key={id}
							label={lib.stores.displayName(lib.stores.UserStore().getUser(id))}
							subLabel={id}
							value
							onValueChange={() => setHidden(storage, id, false)}
						/>
					))}
				</TableRowGroup>
			)
		},
	)(props),
})
