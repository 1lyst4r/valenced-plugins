// Imports
import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { getModules } from '@valenced/modules/finders'
import { withName } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { getErrorStack } from '@valenced/utils/error'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import type { FC, ReactElement, ReactNode } from 'react'
import type { Channel, Message } from './stores'
import { toast } from './ui'

// Types
export interface SheetRow {
	label: string
	icon: string
	danger?: boolean
	belowDelete?: boolean
	onPress(): unknown
}

export interface SheetContext {
	message: Message
	channel: Channel
}

type Sheet = FC<SheetContext>
type Element = ReactElement<{ children?: ReactNode }>

// Functions
export function addMessageActions(
	rows: (context: SheetContext) => SheetRow[],
	onError: (error: string) => void,
	hideNative?: RegExp,
) {
	let unpatch: (() => void) | undefined

	const run = (row: SheetRow) => async () => {
		ActionSheetActionCreators.hideActionSheet()
		try {
			await row.onPress()
		} catch (e) {
			toast(`${row.label} failed: ${e instanceof Error ? e.message : String(e)}`)
			onError(`"${row.label}" failed: ${getErrorStack(e)}`)
		}
	}

	const unsubscribe = getModules(
		withName<Sheet>('LongPressMessageActionSheet'),
		mod => {
			const module = mod as unknown as { default: Sheet }
			unpatch = instead(module, 'default', (args, original) => {
				const tree = Reflect.apply(original, undefined, args) as Element

				try {
					const [{ message, channel }] = args as unknown as [SheetContext]
					const entries = rows({ message, channel })
					const sheet = entries.length || hideNative ? findActionSheet(tree) : undefined
					if (sheet && hideNative) hideRows(sheet, hideNative)
					if (sheet && entries.length) {
						const { ActionSheetRow } = Design
						const render = (row: SheetRow) => {
							const Icon = lookupGeneratedIconComponent(row.icon as never)
							return (
								<ActionSheetRow
									key={row.label}
									label={row.label}
									variant={row.danger ? 'danger' : undefined}
									icon={
										Icon ? <ActionSheetRow.Icon IconComponent={Icon} /> : undefined
									}
									onPress={run(row)}
								/>
							)
						}

						const below = entries.filter(row => row.belowDelete)
						const placed = below.length > 0 && addBelowDelete(sheet, below.map(render))
						const others = placed ? entries.filter(row => !row.belowDelete) : entries

						if (others.length) {
							sheet.props.children = [
								...[sheet.props.children].flat().filter(Boolean),
								<ActionSheetRow.Group key={others[0]!.label}>
									{others.map(render)}
								</ActionSheetRow.Group>,
							]
						}
					}
				} catch (e) {
					onError(`Failed to add message actions: ${getErrorStack(e)}`)
				}

				return tree
			})
		},
		{ returnNamespace: true },
	)

	return () => {
		unsubscribe()
		unpatch?.()
	}
}

function findActionSheet(element: unknown): Element | undefined {
	if (!element || typeof element !== 'object') return
	if (Array.isArray(element)) {
		for (const child of element) {
			const found = findActionSheet(child)
			if (found) return found
		}
		return
	}

	const { type, props } = element as Element
	if (type === Design.ActionSheet) return element as Element
	return findActionSheet(props?.children)
}

function hideRows(element: unknown, hide: RegExp, depth = 0) {
	if (!element || typeof element !== 'object' || depth > 12) return
	if (Array.isArray(element)) {
		for (const child of element) hideRows(child, hide, depth + 1)
		return
	}

	const props = (element as Element).props as { children?: unknown } | undefined
	const children = props?.children
	if (!props || !children || typeof children !== 'object') return
	const hidden = (child: any) => typeof child?.props?.label === 'string' && hide.test(child.props.label)

	if (Array.isArray(children)) {
		const kept = children.filter(child => !hidden(child))
		if (kept.length !== children.length) props.children = kept
		hideRows(kept, hide, depth + 1)
	} else if (hidden(children)) {
		props.children = null
	} else {
		hideRows(children, hide, depth + 1)
	}
}

function addBelowDelete(sheet: Element, rows: ReactNode[]) {
	const trash = lookupGeneratedIconComponent('TrashIcon' as never)
	const matches: ((props: any) => boolean)[] = [
		props => /^delete message$/i.test(props.label),
		props => !!trash && props.icon?.props?.IconComponent === trash,
		props => props.variant === 'danger',
	]

	return matches.some(match =>
		insertAfter(
			sheet,
			child => typeof child?.props?.label === 'string' && match(child.props),
			rows,
		),
	)
}

function insertAfter(
	element: unknown,
	match: (child: any) => boolean,
	rows: ReactNode[],
	depth = 0,
): boolean {
	if (!element || typeof element !== 'object' || depth > 12) return false
	if (Array.isArray(element))
		return element.some(child => insertAfter(child, match, rows, depth + 1))

	const props = (element as Element).props as { children?: any } | undefined
	const children = props?.children
	if (!props || !children || typeof children !== 'object') return false

	const list = Array.isArray(children) ? children : [children]
	const index = list.map(match).lastIndexOf(true)
	if (index < 0) return insertAfter(children, match, rows, depth + 1)

	props.children = [...list.slice(0, index + 1), ...rows, ...list.slice(index + 1)]
	return true
}
