// Imports
import { before, instead } from '@valenced/patcher'

// Types
type Patch = (this: unknown, args: any[], original: (...args: any[]) => any) => unknown

// Functions
export function safeInstead(target: any, key: string, patch: Patch) {
	return instead(target, key, function (this: unknown, args: any[], original: any) {
		let called = false
		let result: unknown
		const self = this
		const call = (...next: any[]) => {
			called = true
			result = Reflect.apply(original, self, next)
			return result
		}

		try {
			return Reflect.apply(patch, this, [args, call])
		} catch {
			return called ? result : Reflect.apply(original, this, args)
		}
	})
}

export function safeBefore(target: any, key: string, patch: (args: any[]) => any[]) {
	return before(target, key, args => {
		try {
			return patch(args)
		} catch {
			return args
		}
	})
}
