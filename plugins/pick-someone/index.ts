// Imports
import type { Message, User } from '../shared/stores'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi

// Functions
async function chatters(channelId: string) {
	const { body } = await lib.modules.rest<Message[]>('get', {
		url: `/channels/${channelId}/messages`,
		query: { limit: 100 },
	})
	const found = new Map<string, User>()
	for (const { author, webhook_id } of body ?? []) {
		if (author.bot || webhook_id) continue
		const cached = lib.stores.UserStore().getUser(author.id)
		found.set(author.id, cached ?? { ...author, globalName: (author as any).global_name })
	}
	return [...found.values()]
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		cleanup(
			lib.commands.registerCommands(
				[
					{
						name: 'pick',
						description: 'Pick a random person from this channel',
						options: [{ name: 'for', description: 'What they are picked for' }],
						async run(values, channel) {
							const people = await chatters(channel.id)
							if (!people.length) {
								lib.ui.toast('Nobody to pick here')
								return
							}
							const name = lib.stores.displayName(people[Math.floor(Math.random() * people.length)])
							const reason = (values.for ?? '').trim()
							return lib.stores.noPing(reason ? `🎲 **${name}** — ${reason}` : `🎲 I pick **${name}**`)
						},
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
})
