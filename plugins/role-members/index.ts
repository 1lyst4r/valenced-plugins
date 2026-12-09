// Imports
import { Stores } from '@valenced/discord/flux'
import { lookupModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { Linking } from 'react-native'
import { registerCommands } from '../../shared/commands'
import { findByProps, rest } from '../../shared/modules'
import { addMessageActions } from '../../shared/sheet'
import { displayName, UserStore } from '../../shared/stores'
import { choose, toast } from '../../shared/ui'

// Types
interface Role {
	id: string
	name: string
}

// Variables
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

async function showMembers(guildId: string, role: Role) {
	let ids: string[] = []
	let partial = false

	try {
		const { body } = await rest<string[]>('get', {
			url: `/guilds/${guildId}/roles/${role.id}/member-ids`,
		})
		ids = (Array.isArray(body) ? body : []).map(String)
		const missing = ids.slice(0, SHOWN).filter(id => !UserStore().getUser(id))
		if (missing.length) {
			findByProps<{ requestMembersById(guild: string, ids: string[], presences: boolean): void }>(
				'requestMembersById',
			)?.requestMembersById(guildId, missing, false)
			await new Promise(resolve => setTimeout(resolve, 800))
		}
	} catch {
		partial = true
		ids = loadedMembers(guildId, role.id)
	}

	if (!ids.length) {
		toast(partial ? 'No loaded members have this role' : 'Nobody has this role')
		return
	}

	const count = ids.length > SHOWN ? `first ${SHOWN} of ${ids.length}` : `${ids.length}`
	choose(
		'ported-role-members',
		`${role.name} (${partial ? 'loaded only: ' : ''}${count})`,
		ids.slice(0, SHOWN).map(id => {
			const user = UserStore().getUser(id)
			return {
				label: user ? `${displayName(user)} (@${user.username})` : id,
				onPress: () => openProfile(id, guildId),
			}
		}),
	)
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		const onError = (error: string) => plugin.reportError(error)

		cleanup(
			addMessageActions(({ message, channel }) => {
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
							choose(
								'ported-role-pick',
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
			registerCommands(
				[
					{
						name: 'rolemembers',
						description: 'List who has a role and open their profiles',
						option: { name: 'role', description: 'Role name', required: true },
						async run(value, channel) {
							const guildId = channel.guild_id
							const roles: Role[] = guildId
								? (store('GuildRoleStore')?.getSortedRoles?.(guildId) ?? [])
								: []
							const wanted = value.trim().toLowerCase().replace(/^@/, '')
							const role =
								roles.find(entry => entry.name.toLowerCase() === wanted) ??
								roles.find(entry => entry.name.toLowerCase().includes(wanted))
							if (!guildId || !role) {
								toast('No role with that name here')
								return
							}
							await showMembers(guildId, role)
						},
					},
				],
				onError,
			),
		)
	},
})
