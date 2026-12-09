// Imports
import { registerCommands } from '../../shared/commands'
import { rest } from '../../shared/modules'
import { displayName, noPing, UserStore } from '../../shared/stores'
import { toast } from '../../shared/ui'
import type { Message, User } from '../../shared/stores'

// Functions
async function chatters(channelId: string) {
	const { body } = await rest<Message[]>('get', {
		url: `/channels/${channelId}/messages`,
		query: { limit: 100 },
	})
	const found = new Map<string, User>()
	for (const { author, webhook_id } of body ?? []) {
		if (author.bot || webhook_id) continue
		const cached = UserStore().getUser(author.id)
		found.set(author.id, cached ?? { ...author, globalName: (author as any).global_name })
	}
	return [...found.values()]
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			registerCommands(
				[
					{
						name: 'pick',
						description: 'Pick a random person from this channel',
						options: [{ name: 'for', description: 'What they are picked for' }],
						async run(values, channel) {
							const people = await chatters(channel.id)
							if (!people.length) {
								toast('Nobody to pick here')
								return
							}
							const name = displayName(people[Math.floor(Math.random() * people.length)])
							const reason = (values.for ?? '').trim()
							return noPing(reason ? `🎲 **${name}** — ${reason}` : `🎲 I pick **${name}**`)
						},
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
})
