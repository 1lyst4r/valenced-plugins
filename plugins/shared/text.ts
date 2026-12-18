// Imports
import { ChannelStore, storeNamed, UserStore } from './stores'

// Functions
export function nameOf(userId: string, guildId?: string | null, author?: any): string {
	const nick = guildId ? storeNamed('GuildMemberStore')?.getNick?.(guildId, userId) : undefined
	const user: any = UserStore().getUser(userId) ?? author
	return nick || user?.globalName || user?.global_name || user?.username || 'Unknown user'
}

function clean(content: string, guildId?: string | null, mentions?: any[]) {
	const mentioned = (id: string) => mentions?.find(user => user?.id === id)

	return content
		.replace(/<@!?(\d+)>/g, (_, id: string) => `@${nameOf(id, guildId, mentioned(id))}`)
		.replace(/<#(\d+)>/g, (_, id: string) => `#${ChannelStore().getChannel(id)?.name ?? 'channel'}`)
		.replace(/<@&(\d+)>/g, (_, id: string) => `@${storeNamed('GuildRoleStore')?.getRole?.(guildId, id)?.name ?? 'role'}`)
		.replace(/<a?(:\w+:)\d+>/g, '$1')
		.replace(/<t:(-?\d+)(?::\w)?>/g, (_, seconds: string) => new Date(Number(seconds) * 1000).toLocaleString())
}

export function textOf(message: any, guildId?: string | null) {
	const forwarded = (message.messageSnapshots ?? message.message_snapshots)?.[0]?.message
	const source = forwarded ?? message
	const parts: string[] = [
		clean(source.content ?? '', guildId, source.mentions),
		...(source.attachments ?? []).map((file: { filename: string }) => `[${file.filename}]`),
		...(source.stickerItems ?? source.sticker_items ?? []).map((sticker: { name: string }) => `[sticker: ${sticker.name}]`),
	]
	const poll = source.poll?.question?.text
	if (poll) parts.push(`[poll: ${poll}]`)

	if (!parts.some(Boolean)) {
		const embed = source.embeds?.[0]
		for (const part of [embed?.rawTitle ?? embed?.title, embed?.rawDescription ?? embed?.description])
			if (typeof part === 'string') parts.push(clean(part, guildId))
	}

	const text = parts.filter(Boolean).join('\n')
	return forwarded ? `(forwarded) ${text || '(no text)'}` : text
}
