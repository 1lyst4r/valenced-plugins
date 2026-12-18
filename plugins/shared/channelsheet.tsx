// Imports
import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { getErrorStack } from '@valenced/utils/error'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { cloneElement, createElement, isValidElement } from 'react'
import { onModule } from './dmrow'
import { safeBefore, safeInstead } from './patch'
import { ChannelStore } from './stores'
import type { ReactElement } from 'react'
import type { SheetRow } from './sheet'
import type { Channel } from './stores'

// Variables
const PATH = 'modules/channel/native/ChannelLongPressActionSheet.tsx'
const SHEETS = /ChannelLongPress|PrivateChannel|DMLongPress/i
const KEY = 'channel-actions'

// Functions
function withGroup(node: any, group: ReactElement, depth = 0): any {
	if (depth > 10) return undefined
	if (Array.isArray(node)) {
		for (const [index, child] of node.entries()) {
			const next = withGroup(child, group, depth + 1)
			if (next !== undefined) return node.map((other, i) => (i === index ? next : other))
		}
		return undefined
	}

	if (!isValidElement<any>(node)) return undefined
	const { children } = node.props
	const list = [children].flat()
	const rows = Design.ActionSheetRow.Group
	if (node.type === Design.ActionSheet || list.some((child: any) => child?.type === rows))
		return cloneElement(node, { children: [...list, group] } as never)

	const next = withGroup(children, group, depth + 1)
	return next === undefined ? undefined : cloneElement(node, { children: next } as never)
}

export function addChannelActions(rows: (channel: Channel) => SheetRow[], onError: (error: string) => void) {
	const patched = new WeakSet<object>()
	const wrapped = new WeakMap<Function, (props: any) => any>()
	const stops: Array<() => void> = []
	let channel: Channel | undefined
	let active = true

	const press = (row: SheetRow) => async () => {
		ActionSheetActionCreators.hideActionSheet()
		try {
			await row.onPress()
		} catch (e) {
			onError(`"${row.label}" failed: ${getErrorStack(e)}`)
		}
	}

	const build = () => {
		const entries = channel ? rows(channel) : []
		if (!entries.length) return undefined
		const { ActionSheetRow } = Design
		return (
			<ActionSheetRow.Group key={KEY}>
				{entries.map(row => {
					const Icon = lookupGeneratedIconComponent(row.icon as never)
					return (
						<ActionSheetRow
							key={row.label}
							label={row.label}
							icon={Icon ? <ActionSheetRow.Icon IconComponent={Icon} /> : undefined}
							onPress={press(row)}
						/>
					)
				})}
			</ActionSheetRow.Group>
		)
	}

	const decorate = (tree: any): any => {
		const group = build()
		if (!group) return tree
		const direct = withGroup(tree, group)
		if (direct !== undefined) return direct

		const render = typeof tree?.type === 'function' ? tree.type : tree?.type?.type
		if (typeof render !== 'function' || render.prototype?.isReactComponent) return tree
		let inner = wrapped.get(render)
		if (!inner) {
			inner = (props: any) => decorate(render(props))
			wrapped.set(render, inner)
		}
		return createElement(inner, { ...tree.props, key: tree.key })
	}

	const patch = (module: any) => {
		const host =
			typeof module?.default === 'function'
				? ([module, 'default'] as const)
				: typeof module?.default?.type === 'function'
					? ([module.default, 'type'] as const)
					: undefined
		if (!active || !host || patched.has(host[0])) return module
		patched.add(host[0])
		stops.push(
			safeInstead(host[0], host[1], function (args, original) {
				const tree = Reflect.apply(original, this, args)
				channel = args[0]?.channel ?? (args[0]?.channelId ? ChannelStore().getChannel(args[0].channelId) : undefined)
				return decorate(tree)
			}),
		)
		return module
	}

	const sheets = ActionSheetActionCreators as any
	if (typeof sheets.openLazy === 'function')
		stops.push(
			safeBefore(sheets, 'openLazy', args => {
				const [sheet, key] = args
				if (typeof sheet?.then !== 'function' || !SHEETS.test(String(key))) return args
				return [sheet.then(patch), ...args.slice(1)]
			}),
		)
	stops.push(onModule(PATH, patch))

	return () => {
		active = false
		for (const stop of stops.splice(0)) stop()
	}
}
