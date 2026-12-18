// Imports
import { lookupModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { instead } from '@valenced/patcher'
import { cloneElement, isValidElement } from 'react'
import type { ComponentType } from 'react'
import { onModule } from './dmrow'

// Types
export interface ChatButton {
	key: string
	label: string
	Icon: ComponentType<any>
	onPress(): void
}

// Variables
const RIGHT = 'modules/chat_input/native/action_buttons/ChatInputRightActions.tsx'
const BUTTON = 'modules/chat_input/native/action_buttons/ChatInputActionButton.tsx'

// Functions
function actionButton() {
	try {
		const found = lookupModuleWithImportedPath(BUTTON) as unknown
		const module: any = Array.isArray(found) ? found[0] : found
		return module?.default ?? module?.ChatInputActionButton
	} catch {}
}

function prepend(node: unknown, element: unknown, depth = 0): unknown {
	if (!isValidElement<any>(node) || depth > 8) return undefined
	const children = node.props?.children
	if (Array.isArray(children)) return cloneElement(node, { children: [element, ...children] } as never)
	const next = prepend(children, element, depth + 1)
	return next === undefined ? undefined : cloneElement(node, { children: next } as never)
}

export function addChatButton(button: ChatButton) {
	const Button = () => {
		const Action = actionButton()
		if (!Action) return null
		return <Action accessibilityLabel={button.label} IconComponent={button.Icon} onPress={button.onPress} />
	}
	const element = <Button key={button.key} />
	let unpatch: (() => void) | undefined

	const stop = onModule(RIGHT, module => {
		const target = typeof module?.default?.type === 'function' ? module.default : module
		const key = target === module ? 'default' : 'type'
		if (typeof target?.[key] !== 'function' || unpatch) return
		unpatch = instead(target, key, function (this: unknown, args: any[], original: any) {
			const out = Reflect.apply(original, this, args)
			try {
				return prepend(out, element) ?? out
			} catch {
				return out
			}
		})
	})

	return () => {
		stop()
		unpatch?.()
	}
}
