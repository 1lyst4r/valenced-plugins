// Imports
import { getModules } from '@valenced/modules/finders'
import { createFilterGenerator } from '@valenced/modules/finders/filters'
import { after } from '@valenced/patcher'
import { cloneElement, isValidElement, useEffect, useState } from 'react'
import { findByProps } from './modules'
import { storeNamed } from './stores'
import type { ReactElement, ReactNode } from 'react'

// Types
interface BarHeight {
	useYouBarTotalHeight(extra?: number): number
}

// Variables
let barHeight: BarHeight | null | undefined

// Functions
export function useBarHeight() {
	if (barHeight === undefined) barHeight = findByProps<BarHeight>('useYouBarTotalHeight') ?? null
	return barHeight ? barHeight.useYouBarTotalHeight() : 96
}

export function useStores(names: string[]) {
	const [, setTick] = useState(0)
	useEffect(() => {
		const update = () => setTick(tick => tick + 1)
		const stores = names.map(storeNamed).filter(store => store?.addChangeListener)
		for (const store of stores) store.addChangeListener(update)
		return () => {
			for (const store of stores) store.removeChangeListener(update)
		}
	}, [])
}

export function addToYouBar(id: string, overlay: ReactElement) {
	const memoNamed = createFilterGenerator(
		([name]: [string], _id: unknown, exports: any) =>
			typeof exports?.type === 'function' && (exports.type.displayName ?? exports.type.name) === name,
		([name]: [string]) => `1lyst4r.${id}.memo:${name}`,
	)
	let unpatch: (() => void) | undefined

	const unsubscribe = getModules(memoNamed('YouBarThemed'), (bar: any) => {
		unpatch = after(bar, 'type', (tree: unknown) => {
			if (!isValidElement<{ children?: ReactNode }>(tree)) return tree
			return cloneElement(tree, {}, tree.props.children, overlay)
		}) as () => void
	})

	return () => {
		unsubscribe()
		unpatch?.()
	}
}
