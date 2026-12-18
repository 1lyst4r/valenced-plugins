// Imports
import { onFluxEventDispatched } from '@valenced/discord/flux'
import { Design } from '@valenced/discord/design'
import type { SharedApi } from '../shared'

// Types
type Entry = [where: string, name: string, at: number]

interface Settings {
	people: Record<string, Entry[]>
}

// Variables
let lib: SharedApi
const defaults: Settings = { people: {} }
const SHOWN = ''
const HANDLE = '@'
const KEEP = 12
const PEOPLE = 3000
const DAY = 86_400_000
const DELAY = 5000
const SAVE = 30_000

let forget: (() => void) | undefined

// Functions
const newest = (entries: Entry[]) => Math.max(...entries.map(entry => entry[2]))

function trim(people: Record<string, Entry[]>) {
	const ids = Object.keys(people)
	if (ids.length <= PEOPLE) return
	ids
		.sort((a, b) => newest(people[b]!) - newest(people[a]!))
		.slice(PEOPLE)
		.forEach(id => delete people[id])
}

const current = (userId: string, where: string): string | undefined => {
	if (where !== SHOWN && where !== HANDLE) return lib.stores.storeNamed('GuildMemberStore')?.getNick?.(where, userId) ?? undefined
	const user = lib.stores.UserStore().getUser(userId)
	return (where === HANDLE ? user?.username : user?.globalName) ?? undefined
}

const describe = (where: string) =>
	where === SHOWN
		? 'display name'
		: where === HANDLE
			? 'username'
			: `nickname in ${lib.stores.GuildStore().getGuild(where)?.name ?? 'a server'}`

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ shared, cleanup, jsonStorage, plugin }) {
		lib = shared
		let people: Record<string, Entry[]> | undefined
		let saving: ReturnType<typeof setTimeout> | undefined
		let active = true

		const memory = () => {
			if (!people && jsonStorage.loaded) people = { ...lib.settings.read(jsonStorage, defaults).people }
			return people
		}

		const save = () => {
			saving = undefined
			if (!people) return
			trim(people)
			lib.settings.write(jsonStorage, defaults, { people })
		}

		const note = (userId: string, where: string, name: unknown) => {
			const known = memory()
			if (!known || typeof name !== 'string' || !name) return
			const entries = (known[userId] ??= [])
			const found = entries.find(entry => entry[0] === where && entry[1] === name)
			const now = Date.now()

			if (found) {
				if (now - found[2] < DAY) return
				found[2] = now
			} else {
				entries.push([where, name, now])
				if (entries.length > KEEP) entries.sort((a, b) => a[2] - b[2]).shift()
			}
			saving ??= setTimeout(save, SAVE)
		}

		const person = (user: any) => {
			if (!user?.id || user.discriminator === '0000') return
			note(user.id, HANDLE, user.username)
			note(user.id, SHOWN, user.global_name ?? user.globalName)
		}

		const stored = (userId: string | undefined, guildId?: string) => {
			if (!userId) return
			person(lib.stores.UserStore().getUser(userId))
			if (guildId) note(userId, guildId, current(userId, guildId))
		}

		const seen = (user: any, guildId?: string, nick?: unknown) => {
			if (!user?.id || user.discriminator === '0000') return
			stored(user.id, guildId)
			person(user)
			if (guildId) note(user.id, guildId, nick)
		}

		const listen = (type: string, handle: (payload: any) => void) =>
			onFluxEventDispatched<any>(type, payload => {
				try {
					handle(payload)
				} catch (e) {
					plugin.reportError(String(e))
				}
				return payload
			})

		const everyone = () => {
			if (!active) return
			const friends: string[] = lib.stores.storeNamed('RelationshipStore')?.getFriendIDs?.() ?? []
			for (const id of friends) stored(id)
		}
		setTimeout(everyone, DELAY)

		const show = (userId: string) => {
			const entries = [...(memory()?.[userId] ?? [])]
				.filter(([where, name]) => (where !== SHOWN && where !== HANDLE) || name !== current(userId, where))
				.sort((a, b) => b[2] - a[2])

			const lines = entries.map(([where, name, at]) => {
				const now = where !== SHOWN && where !== HANDLE && current(userId, where) === name
				return `${name}\n${describe(where)} · ${now ? 'current' : `last seen ${new Date(at).toLocaleDateString()}`}`
			})

			lib.ui.alert(
				'who-is-this',
				'Who Is This?',
				lines.join('\n\n') || 'No other names seen yet. Names are remembered from the day you turn this on.',
			)
		}

		forget = () => {
			people = {}
			save()
		}

		cleanup(
			listen('MESSAGE_CREATE', ({ message, guildId }) => {
				if (message?.webhook_id) return
				seen(message?.author, guildId ?? message?.guild_id, message?.member?.nick)
			}),
			listen('LOAD_MESSAGES_SUCCESS', ({ messages }) => {
				for (const message of messages ?? []) if (!message.webhook_id) seen(message.author)
			}),
			listen('USER_UPDATE', ({ user }) => seen(user)),
			listen('GUILD_MEMBER_ADD', ({ guildId, user, nick }) => seen(user, guildId, nick)),
			listen('GUILD_MEMBER_UPDATE', ({ guildId, user, nick }) => seen(user, guildId, nick)),
			listen('PRESENCE_UPDATES', ({ updates }) => {
				for (const update of updates ?? []) if (update.user?.username) seen(update.user)
			}),
			listen('CONNECTION_OPEN', () => setTimeout(everyone, DELAY)),
			lib.profilemenu.addProfileMenuItem('who-is-this', userId => ({ label: 'Who Is This?', action: () => show(userId) })),
			() => {
				active = false
				if (saving) {
					clearTimeout(saving)
					save()
				}
				forget = undefined
			},
		)
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage(
		defaults,
		[{ type: 'note', text: 'Names you come across are saved on this phone. Open someone’s profile ⋯ menu to see them.' }],
		({ storage }) => {
			const { TableRow, TableRowGroup } = Design
			const clear = () => {
				if (forget) forget()
				else lib.settings.write(storage, defaults, { people: {} })
				lib.ui.toast('Saved names cleared')
			}
			return (
				<TableRowGroup>
					<TableRow label="Forget saved names" variant="danger" onPress={clear} />
				</TableRowGroup>
			)
		},
	)(props),
})
