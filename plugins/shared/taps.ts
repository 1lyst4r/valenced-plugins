// Imports
import { onModule } from './dmrow'

// Variables
const PATH = 'modules/messages/native/MessagesHandlers.tsx'

// Functions
export function onMessageTap(onTap: (messageId: string) => void) {
	const wrapped = new WeakSet<object>()
	let active = true
	let restore: (() => void) | undefined

	const wrap = (handlers: any) => {
		const original = handlers.handleTapMessage
		if (wrapped.has(handlers) || typeof original !== 'function') return
		wrapped.add(handlers)
		Object.defineProperty(handlers, 'handleTapMessage', {
			configurable: true,
			enumerable: true,
			writable: true,
			value: function (this: unknown, ...args: any[]) {
				const result = original.apply(this, args)
				const messageId = args[0]?.nativeEvent?.messageId
				if (active && messageId) onTap(String(messageId))
				return result
			},
		})
	}

	const stop = onModule(PATH, module => {
		const prototype = (module?.MessagesHandlers ?? module?.default?.MessagesHandlers)?.prototype
		const descriptor = prototype && Object.getOwnPropertyDescriptor(prototype, 'params')
		if (!active || !descriptor?.get) return

		const get = function (this: unknown) {
			if (active && this !== prototype)
				try {
					wrap(this)
				} catch {}
			return descriptor.get!.call(this)
		}
		Object.defineProperty(prototype, 'params', { ...descriptor, get })
		restore = () => {
			if (Object.getOwnPropertyDescriptor(prototype, 'params')?.get === get)
				Object.defineProperty(prototype, 'params', descriptor)
		}
	})

	return () => {
		active = false
		stop()
		restore?.()
	}
}
