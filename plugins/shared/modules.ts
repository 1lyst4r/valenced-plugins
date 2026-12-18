// Imports
import { lookupModule } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { Linking } from 'react-native'

// Types
export interface OutgoingMessage {
	content: string
	tts?: boolean
	invalidEmojis?: unknown[]
	validNonShortcutEmojis?: unknown[]
}

export interface SendOptions {
	messageReference?: unknown
	allowedMentions?: { parse?: string[]; replied_user?: boolean }
	location?: string
	[key: string]: unknown
}

export interface MessageActions {
	sendMessage(
		channelId: string,
		message: OutgoingMessage,
		waitForChannel?: boolean,
		options?: SendOptions,
	): unknown
	editMessage(
		channelId: string,
		messageId: string,
		message: { content: string },
	): unknown
	receiveMessage: unknown
}

export interface RestResponse<T = any> {
	ok: boolean
	status: number
	body: T
}

type RestMethod = 'get' | 'post' | 'put' | 'patch' | 'del'

// Functions
export function findByProps<T>(...props: string[]): T | undefined {
	const filter = (withProps as unknown as (...names: string[]) => never)(...props)
	const [exports] = lookupModule(filter) as unknown as [T | undefined]
	return exports
}

export const messageActions = () =>
	findByProps<MessageActions>('sendMessage', 'receiveMessage')

export function sendText(
	channelId: string,
	content: string,
	waitForChannel?: boolean,
) {
	const actions = messageActions()
	if (!actions) throw new Error('Discord message sender not found')

	return actions.sendMessage(
		channelId,
		{ content, tts: false, invalidEmojis: [], validNonShortcutEmojis: [] },
		waitForChannel,
		{},
	)
}

export function sendLocal(channelId: string, content: string) {
	findByProps<{ sendBotMessage(channelId: string, content: string): void }>(
		'sendBotMessage',
	)?.sendBotMessage(channelId, content)
}

export function insertIntoInput(channelId: string, text: string) {
	const input = findByProps<{
		getBestActiveInputForChannelId(
			channelId: string,
		): { insertText(text: string): void } | undefined
	}>('getBestActiveInputForChannelId')?.getBestActiveInputForChannelId(
		channelId,
	)
	input?.insertText(text)
	return !!input
}

export function rest<T = any>(
	method: RestMethod,
	request: {
		url: string
		body?: unknown
		query?: Record<string, string | number>
	},
): Promise<RestResponse<T>> {
	const module = findByProps<{
		HTTP: Record<RestMethod, (request: object) => Promise<RestResponse<T>>>
	}>('HTTP')
	if (!module) return Promise.reject(new Error('Discord HTTP module not found'))
	return module.HTTP[method](request)
}

export function openChannel(channelId: string, guildId?: string | null, messageId?: string) {
	const path = `/channels/${guildId ?? '@me'}/${channelId}${messageId ? `/${messageId}` : ''}`
	try {
		const router = findByProps<{ transitionTo(path: string): void }>('transitionToGuild', 'transitionTo')
		if (router) {
			router.transitionTo(path)
			return
		}
	} catch {}
	try {
		if (!guildId && !messageId) {
			const channels = findByProps<{ selectPrivateChannel(id: string): void }>('selectPrivateChannel')
			if (channels) {
				channels.selectPrivateChannel(channelId)
				return
			}
		}
	} catch {}
	Linking.openURL(`https://discord.com${path}`)
}
