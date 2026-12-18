// Imports
import { Dispatcher } from '@valenced/discord/common/flux'
import { getModules } from '@valenced/modules/finders'
import { withName } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { getErrorStack } from '@valenced/utils/error'
import type { Message } from './stores'

// Types
export interface ContentNode {
	type?: string
	content?: unknown
	lang?: string
	items?: ContentNode[][]
}

export interface RowMessage {
	id: string
	channelId?: string
	guildId?: string | null
	authorId?: string
	username?: string
	content?: ContentNode[]
	[key: string]: any
}

export interface Row {
	type?: number
	changeType?: number
	backgroundHighlight?: { backgroundColor?: number | null; gutterColor?: number | null } | null
	message?: RowMessage
}

interface RowManager {
	prototype: { generate(args: { message: Message }): Row }
}

// Variables
const MessageRowType = 1
const UpdateChangeType = 2
const changed = new Set<string>()

// Functions
export const textNode = (content: string): ContentNode => ({
	type: 'text',
	content,
})

export const appendText = (message: RowMessage, text: string): RowMessage => ({
	...message,
	content: [...(message.content ?? []), textNode(text)],
})

export function rerender(channelId: string, messageId: string) {
	changed.add(messageId)
	Dispatcher.dispatch({
		type: 'MESSAGE_UPDATE',
		message: { id: messageId, channel_id: channelId },
	} as never)
}

export function onMessageRow(
	transform: (message: RowMessage, record: Message, row: Row) => RowMessage,
	onError: (error: string) => void,
) {
	let unpatch: (() => void) | undefined
	let reported = false

	const unsubscribe = getModules(
		withName<RowManager>('RowManager'),
		({ prototype }) => {
			unpatch = instead(prototype, 'generate', function (args, original) {
				const row = Reflect.apply(original, this, args) as Row
				if (row?.type !== MessageRowType || !row.message) return row

				try {
					const record = (args as unknown as [{ message: Message }])[0].message
					const message = transform(row.message, record, row)
					if (changed.delete(row.message.id))
						row.changeType = UpdateChangeType
					row.message = message
				} catch (e) {
					if (!reported) {
						reported = true
						onError(`Failed to change a message row: ${getErrorStack(e)}`)
					}
				}

				return row
			})
		},
	)

	return () => {
		unsubscribe()
		unpatch?.()
		changed.clear()
	}
}
