// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { before } from '@valenced/patcher'
import type { MessageActions } from './modules'

// Functions
export function onOutgoingText(transform: (content: string) => string) {
	const unpatches: Array<() => void> = []

	const unsubscribe = getModules(
		withProps<MessageActions>('sendMessage', 'receiveMessage'),
		actions => {
			const rewrite = (message?: { content?: unknown }) => {
				if (typeof message?.content === 'string')
					message.content = transform(message.content)
			}

			unpatches.push(
				before(actions, 'sendMessage', args => {
					rewrite(args[1])
					return args
				}),
				before(actions, 'editMessage', args => {
					rewrite(args[2])
					return args
				}),
			)
		},
	)

	return () => {
		unsubscribe()
		for (const unpatch of unpatches.splice(0)) unpatch()
	}
}
