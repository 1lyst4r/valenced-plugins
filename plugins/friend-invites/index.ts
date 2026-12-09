// Imports
import { registerCommands } from '../../shared/commands'
import { findByProps, sendLocal } from '../../shared/modules'

// Types
interface Invite {
	code: string
	expires_at: string
	max_uses: number
	uses: number
}

interface FriendInvites {
	createFriendInvite(): Promise<Invite>
	getAllFriendInvites(): Promise<Invite[]>
	revokeFriendInvites(): Promise<unknown>
}

// Functions
function invites() {
	const module = findByProps<FriendInvites>('createFriendInvite')
	if (!module) throw new Error('Discord friend invite module not found')
	return module
}

const describe = (invite: Invite) =>
	`https://discord.gg/${invite.code} · expires <t:${Math.round(Date.parse(invite.expires_at) / 1000)}:R> · used ${invite.uses}/${invite.max_uses}`

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			registerCommands(
				[
					{
						name: 'friend-invite-create',
						description: 'Create a friend invite link',
						async run(_, channel) {
							sendLocal(channel.id, describe(await invites().createFriendInvite()))
						},
					},
					{
						name: 'friend-invite-list',
						description: 'List your friend invite links',
						async run(_, channel) {
							const all = await invites().getAllFriendInvites()
							sendLocal(channel.id, all.map(describe).join('\n') || 'You have no friend invites.')
						},
					},
					{
						name: 'friend-invite-revoke',
						description: 'Revoke all of your friend invite links',
						async run(_, channel) {
							await invites().revokeFriendInvites()
							sendLocal(channel.id, 'All friend invites were revoked.')
						},
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
})
