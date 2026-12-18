// Imports
import { Stores } from '@valenced/discord/flux'

// Types
export interface User {
	id: string
	username: string
	globalName?: string | null
	discriminator: string
	bot?: boolean
}

export interface Channel {
	id: string
	guild_id?: string | null
	name?: string
	type: number
	recipients?: string[]
}

export interface Attachment {
	id: string
	filename: string
	url: string
	content_type?: string
	description?: string
}

export interface Message {
	id: string
	channel_id: string
	content: string
	author: User
	timestamp: unknown
	flags: number
	nonce?: string
	attachments: Attachment[]
	embeds: any[]
	mentions: Array<string | { id: string }>
	mentionEveryone?: boolean
	mention_everyone?: boolean
	stickerItems?: Array<{ id: string; name: string }>
	[key: string]: any
}

// Variables
export const DM = 1
export const GROUP_DM = 3

export const mentionsUser =(message: Message, userId: string) =>
	!!message.mentions?.some(mention =>
		typeof mention === 'string' ? mention === userId : mention.id === userId,
	)

export const byId = (a: string, b: string) => a.length - b.length || a.localeCompare(b)

// Functions
export const storeNamed = (name: string) => (Stores as unknown as Record<string, any>)[name]

const store = <T>(name: string) => storeNamed(name) as T

export const UserStore = () =>
	store<{
		getUser(id: string): User | undefined
		getCurrentUser(): User
	}>('UserStore')

export const ChannelStore = () =>
	store<{ getChannel(id: string): Channel | undefined }>('ChannelStore')

export const GuildStore = () =>
	store<{
		getGuild(id: string): { id: string; name: string } | undefined
		getGuilds(): Record<string, { id: string; name: string }>
	}>('GuildStore')

export const MessageStore = () =>
	store<{
		getMessage(channelId: string, messageId: string): Message | undefined
		getMessages(channelId: string): { toArray(): Message[] } | undefined
	}>('MessageStore')

export const SelectedChannelStore = () =>
	store<{ getChannelId(): string | undefined }>('SelectedChannelStore')

export const RelationshipStore = () =>
	store<{
		getRelationshipType?(id: string): number
		isFriend(id: string): boolean
		isBlocked(id: string): boolean
	}>('RelationshipStore')

export const displayName = (user?: User) =>
	user ? (user.globalName ?? user.username) : 'Unknown user'

export function channelName(channelId: string) {
	const channel = ChannelStore().getChannel(channelId)
	if (!channel) return 'unknown channel'
	if (channel.type === GROUP_DM)
		return (
			channel.name ||
			`group with ${(channel.recipients ?? []).map(id => displayName(UserStore().getUser(id))).join(', ')}`
		)
	if (channel.name) return `#${channel.name}`
	const recipient = channel.recipients?.[0]
	return recipient
		? `DM with ${displayName(UserStore().getUser(recipient))}`
		: 'a DM'
}

export const noPing = (content: string) =>
	content
		.replace(
			/<@!?(\d+)>/g,
			(_, id: string) => `@​${displayName(UserStore().getUser(id))}`,
		)
		.replace(/<@&\d+>/g, '@​role')
		.replace(/@(everyone|here)/g, '@​$1')
