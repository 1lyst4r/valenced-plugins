// Imports
import { rest } from '../../shared/modules'
import { addMessageActions } from '../../shared/sheet'
import { channelName, displayName, GuildStore } from '../../shared/stores'
import { alert, toast } from '../../shared/ui'
import type { Channel, User } from '../../shared/stores'

// Functions
async function count(user: User, channel: Channel) {
	const url = channel.guild_id
		? `/guilds/${channel.guild_id}/messages/search`
		: `/channels/${channel.id}/messages/search`
	const response = await rest<{ total_results?: number }>('get', {
		url,
		query: { author_id: user.id },
	})

	const total = response.body?.total_results
	if (response.status === 202 || total === undefined) {
		toast('Discord is still indexing. Try again in a moment.')
		return
	}

	const where = channel.guild_id
		? (GuildStore().getGuild(channel.guild_id)?.name ?? 'this server')
		: channelName(channel.id)

	alert(
		'ported-message-count',
		displayName(user),
		`${total.toLocaleString()} message${total === 1 ? '' : 's'} in ${where}.\n\nOnly channels you can see are counted.`,
	)
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			addMessageActions(
				({ message, channel }) => [
					{
						label: 'Message Count',
						icon: 'ChatIcon',
						onPress: () => count(message.author, channel),
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
})
