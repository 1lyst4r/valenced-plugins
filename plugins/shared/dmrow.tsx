// Imports
import { getModuleWithImportedPath, lookupModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { instead } from '@valenced/patcher'
import { cloneElement, isValidElement } from 'react'
import type { ReactElement } from 'react'
import { SelectedChannelStore } from './stores'

// Types
type Extra = (channelId: string) => ReactElement | null

interface Host {
	target: any
	key: string
}

// Variables
const ROW = 'modules/main_tabs_v2/native/tabs/messages/items/channel/MessagesItemChannelContent.tsx'
const HEADER = 'modules/main_tabs_v2/native/channel/header/PrivateChannelButtons.tsx'

// Functions
export function onModule(path: string, callback: (module: any) => void) {
	let done = false
	let unsubscribe: (() => void) | undefined
	const run = (module: any) => {
		const found = module?.['0'] ?? module
		if (done || !found) return
		done = true
		callback(found)
	}

	try {
		const loaded = lookupModuleWithImportedPath(path) as unknown
		run(Array.isArray(loaded) ? loaded[0] : loaded)
	} catch {}
	if (!done) unsubscribe = getModuleWithImportedPath(path, run) as unknown as () => void

	return () => {
		done = true
		unsubscribe?.()
	}
}

function hostOf(module: any): Host | undefined {
	if (typeof module?.default === 'function') return { target: module, key: 'default' }
	if (typeof module?.default?.type === 'function') return { target: module.default, key: 'type' }
	if (typeof module?.default?.type?.render === 'function') return { target: module.default.type, key: 'render' }
}

function flatStyle(style: unknown): Record<string, unknown> {
	if (Array.isArray(style)) return Object.assign({}, ...style.map(flatStyle))
	return style && typeof style === 'object' ? (style as Record<string, unknown>) : {}
}

function isNameBox(node: any) {
	const style = flatStyle(node?.props?.style)
	return style.flexDirection === 'row' && style.flex === 1 && style.minWidth === 0 && Array.isArray(node.props.children)
}

function afterName(node: unknown, extra: ReactElement, depth = 0): unknown {
	if (!isValidElement<any>(node) || depth > 8) return undefined
	if (isNameBox(node)) {
		const [name, ...rest] = node.props.children
		return cloneElement(node, { children: [name, extra, ...rest] } as never)
	}

	const children = node.props?.children
	if (!children || typeof children !== 'object') return undefined
	const list = Array.isArray(children) ? children : [children]
	for (const [index, child] of list.entries()) {
		const next = afterName(child, extra, depth + 1)
		if (next === undefined) continue
		const copy = [...list]
		copy[index] = next
		return cloneElement(node, { children: Array.isArray(children) ? copy : copy[0] } as never)
	}
	return undefined
}

function patchPath(path: string, wrap: (props: any, out: unknown) => unknown) {
	let unpatch: (() => void) | undefined
	const stop = onModule(path, module => {
		const host = hostOf(module)
		if (!host || unpatch) return
		unpatch = instead(host.target, host.key, function (this: unknown, args: any[], original: any) {
			const out = Reflect.apply(original, this, args)
			try {
				return wrap(args[0], out) ?? out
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

export const addToDmRow = (extra: Extra) =>
	patchPath(ROW, (props, out) => {
		const channelId = props?.channel?.id ?? props?.channelId
		const element = typeof channelId === 'string' ? extra(channelId) : null
		return element ? afterName(out, element) : out
	})

export const addToDmHeader = (extra: Extra) =>
	patchPath(HEADER, (props, out) => {
		const channelId = props?.channel?.id ?? props?.channelId ?? SelectedChannelStore().getChannelId()
		const element = typeof channelId === 'string' ? extra(channelId) : null
		if (!element || !isValidElement<any>(out)) return out
		const children = [out.props.children].flat().filter(child => child != null)
		return cloneElement(out, { children: [element, ...children] } as never)
	})
