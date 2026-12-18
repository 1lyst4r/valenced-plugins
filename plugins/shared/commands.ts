// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'
import { safeInstead } from './patch'
import { getErrorStack } from '@valenced/utils/error'
import { sendText } from './modules'
import type { Channel } from './stores'

// Types
export interface OptionSpec {
	name: string
	description: string
	required?: boolean
	choices?: Array<{ name: string; value: string }>
}

export interface CommandSpec {
	name: string
	description: string
	options?: OptionSpec[]
	run(values: Record<string, string>, channel: Channel): unknown
}

interface BuiltIns {
	getBuiltInCommands(types?: unknown, all?: unknown, textOnly?: unknown): unknown
}

// Variables
const STRING = 3
const CHAT = 1
const BUILT_IN = 0
const SECTION = '-1'

// Functions
function idFor(name: string) {
	let hash = 0
	for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 90000
	return String(-700000 - hash)
}

const wantsChat = (types: unknown) =>
	Array.isArray(types)
		? types.includes(CHAT)
		: types instanceof Set
			? types.has(CHAT)
			: types === CHAT

function valuesOf(args: unknown) {
	const values: Record<string, string> = {}
	if (!Array.isArray(args)) return values
	for (const option of args) {
		if (option && typeof option.name === 'string' && option.value != null)
			values[option.name] = String(option.value)
	}
	return values
}

function toOption(option: OptionSpec) {
	return {
		name: option.name,
		displayName: option.name,
		description: option.description,
		displayDescription: option.description,
		required: option.required ?? false,
		type: STRING,
		...(option.choices && {
			choices: option.choices.map(choice => ({
				name: choice.name,
				displayName: choice.name,
				value: choice.value,
			})),
		}),
	}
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
		applicationId: SECTION,
		inputType: BUILT_IN,
		type: CHAT,
		options: (spec.options ?? []).map(toOption),
		execute(args: unknown, context: { channel?: Channel } | undefined) {
			const channel = context?.channel
			if (!channel) return
			Promise.resolve()
				.then(() => spec.run(valuesOf(args), channel))
				.then(result => {
					if (typeof result === 'string' && result) sendText(channel.id, result)
				})
				.catch(e => onError(`/${spec.name} failed: ${getErrorStack(e)}`))
		},
	}))

	const unpatches: Array<() => void> = []
	const unsubscribe = getModules(withProps<BuiltIns>('getBuiltInCommands'), module => {
		const lists = new WeakMap<object, unknown[]>()
		unpatches.push(
			safeInstead(module, 'getBuiltInCommands', function (args, original) {
				const result = Reflect.apply(original, this, args)
				if (!Array.isArray(result)) return result

				const [types, all, textOnly] = args as unknown as [unknown, unknown, unknown]
				if (all !== true && (!wantsChat(types) || textOnly === true)) return result

				let list = lists.get(result)
				if (!list) {
					const missing = commands.filter(command => !result.some(item => item?.id === command.id))
					list = missing.length ? [...result, ...missing] : result
					lists.set(result, list)
				}
				return list
			}),
		)
	})

	return () => {
		unsubscribe()
		for (const unpatch of unpatches.splice(0)) unpatch()
	}
}
