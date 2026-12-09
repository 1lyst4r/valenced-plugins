// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { getErrorStack } from '@valenced/utils/error'
import { sendText } from './modules'
import type { Channel } from './stores'

// Types
export interface CommandSpec {
	name: string
	description: string
	option?: { name: string; description: string; required?: boolean }
	run(value: string, channel: Channel): unknown
}

// Variables
const STRING = 3
const CHAT = 1

// Functions
function idFor(name: string) {
	let hash = 0
	for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 900000000
	return String(-100000 - hash)
}

export function registerCommands(
	specs: CommandSpec[],
	onError: (error: string) => void,
) {
	const commands = specs.map(spec => ({
		id: idFor(spec.name),
		untranslatedName: spec.name,
		name: spec.name,
		displayName: spec.name,
		description: spec.description,
		displayDescription: spec.description,
		untranslatedDescription: spec.description,
		applicationId: '-1',
		inputType: 0,
		type: CHAT,
		options: spec.option
			? [
					{
						name: spec.option.name,
						displayName: spec.option.name,
						description: spec.option.description,
						displayDescription: spec.option.description,
						required: spec.option.required ?? false,
						type: STRING,
					},
				]
			: [],
		async execute(
			args: Array<{ value: string }>,
			context: { channel: Channel },
		) {
			try {
				const result = await spec.run(args[0]?.value ?? '', context.channel)
				if (typeof result === 'string') sendText(context.channel.id, result)
			} catch (e) {
				onError(`/${spec.name} failed: ${getErrorStack(e)}`)
			}
		},
	}))

	let unpatch: (() => void) | undefined
	const unsubscribe = getModules(
		withProps<{ getBuiltInCommands(...args: unknown[]): unknown[] }>(
			'getBuiltInCommands',
		),
		module => {
			unpatch = instead(module, 'getBuiltInCommands', function (args, original) {
				const builtIn = Reflect.apply(original, this, args) as unknown[]
				const type = (args as unknown[])[0]
				const wanted = Array.isArray(type)
					? type.includes(CHAT)
					: type === CHAT
				return wanted ? builtIn.concat(commands) : builtIn
			})
		},
	)

	return () => {
		unsubscribe()
		unpatch?.()
	}
}
