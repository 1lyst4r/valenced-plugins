// Imports
import { rest } from '../../shared/modules'
import { addProfileMenuItem } from '../../shared/profilemenu'
import {
	channelName,
	ChannelStore,
	displayName,
	GuildStore,
	SelectedChannelStore,
	UserStore,
} from '../../shared/stores'
import { alert, toast } from '../../shared/ui'
import type { Channel } from '../../shared/stores'

// Functions
function openChannelWith(userId: string) {
	const channelId = SelectedChannelStore().getChannelId()
	const channel = channelId ? ChannelStore().getChannel(channelId) : undefined
	if (!channel) return
	const mine = userId === UserStore().getCurrentUser()?.id
	if (channel.guild_id || mine || channel.recipients?.includes(userId)) return channel
}

async function count(userId: string, channel: Channel) {
	const url = channel.guild_id
		? `/guilds/${channel.guild_id}/messages/search`
		: `/channels/${channel.id}/messages/search`
	const response = await rest<{ total_results?: number }>('get', {
		url,
		query: { author_id: userId },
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
		displayName(UserStore().getUser(userId)),
		`${total.toLocaleString()} message${total === 1 ? '' : 's'} in ${where}.\n\nOnly channels you can see are counted.`,
	)
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			addProfileMenuItem('ported-message-count', userId => {
				const channel = openChannelWith(userId)
				if (!channel) return null

				return {
					label: 'Message Count',
					action: () => {
						count(userId, channel).catch(e => {
							toast('Could not count their messages')
							plugin.reportError(String(e))
						})
					},
				}
			}),
		)
	},
})
