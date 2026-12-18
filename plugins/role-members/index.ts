// Imports
import { Stores } from '@valenced/discord/flux'
import { lookupModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { getModules } from '@valenced/modules/finders'
import { withName } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { Linking } from 'react-native'
import type { SharedApi } from '../shared'

// Types
interface Role {
	id: string
	name: string
}

interface Pill {
	default(props: { role?: Role; roleId?: string; guildId?: string }): any
}

// Variables
let lib: SharedApi
const SHOWN = 100
const PROFILE = 'modules/user_profile/native/showUserProfileActionSheet.tsx'

// Functions
const store = (name: string) => (Stores as unknown as Record<string, any>)[name]

const roleOf = (guildId: string, roleId: string): Role | undefined =>
	store('GuildRoleStore')?.getRole?.(guildId, roleId)

const loadedMembers = (guildId: string, roleId: string): string[] =>
	(store('GuildMemberStore')?.getMembers?.(guildId) ?? [])
		.filter((member: any) => member.roles?.includes(roleId))
		.map((member: any) => String(member.userId))

function openProfile(userId: string, guildId: string) {
	try {
		const [module] = lookupModuleWithImportedPath(PROFILE) as unknown as [any]
		const show = module?.default ?? module
		if (typeof show === 'function') {
			show({ userId, guildId })
			return
		}
	} catch {}
	Linking.openURL(`https://discord.com/users/${userId}`)
}

function guildFor(roleId: string, hint?: string) {
	const open = lib.stores.ChannelStore().getChannel(lib.stores.SelectedChannelStore().getChannelId() ?? '')?.guild_id
	const guilds = [hint, open, ...Object.keys(lib.stores.GuildStore().getGuilds())]
	return guilds.find(guildId => guildId && roleOf(guildId, roleId))
}

function patchRolePill(module: Pill, onError: (error: string) => void) {
	return instead(module, 'default', function (args, original) {
		const pill = Reflect.apply(original, this, args)
		try {
			const props = args[0]
			const roleId = props?.role?.id ?? props?.roleId
			const press = pill?.props?.onPress
			if (!roleId || typeof press !== 'function') return pill
			const guildId = guildFor(roleId, props?.guildId)
			const role = guildId ? roleOf(guildId, roleId) : undefined
			if (!guildId || !role) return pill

			return {
				...pill,
				props: {
					...pill.props,
					onPress: () => {
						showMembers(guildId, role).catch(e => onError(String(e)))
					},
					onLongPress: pill.props.onLongPress ?? press,
				},
			}
		} catch {
			return pill
		}
	})
}

async function showMembers(guildId: string, role: Role) {
	let ids: string[] = []
	let partial = false

	try {
		const { body } = await lib.modules.rest<string[]>('get', {
			url: `/guilds/${guildId}/roles/${role.id}/member-ids`,
		})
		ids = (Array.isArray(body) ? body : []).map(String)
		const missing = ids.slice(0, SHOWN).filter(id => !lib.stores.UserStore().getUser(id))
		if (missing.length) {
			lib.modules.findByProps<{ requestMembersById(guild: string, ids: string[], presences: boolean): void }>(
				'requestMembersById',
			)?.requestMembersById(guildId, missing, false)
			await new Promise(resolve => setTimeout(resolve, 800))
		}
	} catch {
		partial = true
		ids = loadedMembers(guildId, role.id)
	}

	if (!ids.length) {
		lib.ui.toast(partial ? 'No loaded members have this role' : 'Nobody has this role')
		return
	}

	const count = ids.length > SHOWN ? `first ${SHOWN} of ${ids.length}` : `${ids.length}`
	lib.ui.choose(
		'role-members',
		`${role.name} (${partial ? 'loaded only: ' : ''}${count})`,
		ids.slice(0, SHOWN).map(id => {
			const user = lib.stores.UserStore().getUser(id)
			return {
				label: user ? `${lib.stores.displayName(user)} (@${user.username})` : id,
				onPress: () => openProfile(id, guildId),
			}
		}),
	)
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		const onError = (error: string) => plugin.reportError(error)
		let unpatch: (() => void) | undefined

		cleanup(
			getModules(
				withName('ThemedRolePill'),
				module => {
					unpatch = patchRolePill(module as unknown as Pill, onError)
				},
				{ returnNamespace: true },
			),
			() => unpatch?.(),
			lib.sheet.addMessageActions(({ message, channel }) => {
				const guildId = channel.guild_id
				if (!guildId) return []
				const member = store('GuildMemberStore')?.getMember?.(guildId, message.author.id)
				const roles = ((member?.roles ?? []) as string[]).flatMap(id => roleOf(guildId, id) ?? [])
				if (!roles.length) return []

				return [
					{
						label: 'Role Members',
						icon: 'GroupIcon',
						onPress: () =>
							lib.ui.choose(
								'role-pick',
								'Whose role?',
								roles.map(role => ({
									label: role.name,
									onPress: () => {
										showMembers(guildId, role).catch(e => onError(String(e)))
									},
								})),
							),
					},
				]
			}, onError),
		)
	},
})
