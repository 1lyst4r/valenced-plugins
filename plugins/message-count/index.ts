// Imports
import type { Channel } from '../shared/stores'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi

// Functions
function openChannelWith(userId: string) {
	const channelId = lib.stores.SelectedChannelStore().getChannelId()
	const channel = channelId ? lib.stores.ChannelStore().getChannel(channelId) : undefined
	if (!channel) return
	const mine = userId === lib.stores.UserStore().getCurrentUser()?.id
	if (channel.guild_id || mine || channel.recipients?.includes(userId)) return channel
}

async function count(userId: string, channel: Channel) {
	const url = channel.guild_id
		? `/guilds/${channel.guild_id}/messages/search`
		: `/channels/${channel.id}/messages/search`
	const response = await lib.modules.rest<{ total_results?: number }>('get', {
		url,
		query: { author_id: userId },
	})

	const total = response.body?.total_results
	if (response.status === 202 || total === undefined) {
		lib.ui.toast('Discord is still indexing. Try again in a moment.')
		return
	}

	const where = channel.guild_id
		? (lib.stores.GuildStore().getGuild(channel.guild_id)?.name ?? 'this server')
		: lib.stores.channelName(channel.id)

	lib.ui.alert(
		'message-count',
		lib.stores.displayName(lib.stores.UserStore().getUser(userId)),
		`${total.toLocaleString()} message${total === 1 ? '' : 's'} in ${where}.\n\nOnly channels you can see are counted.`,
	)
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		cleanup(
			lib.profilemenu.addProfileMenuItem('message-count', userId => {
				const channel = openChannelWith(userId)
				if (!channel) return null

				return {
					label: 'Message Count',
					action: () => {
						count(userId, channel).catch(e => {
							lib.ui.toast('Could not count their messages')
							plugin.reportError(String(e))
						})
					},
				}
			}),
		)
	},
})
