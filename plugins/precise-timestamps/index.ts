// Imports
import { getModules } from '@valenced/modules/finders'
import { withProps } from '@valenced/modules/finders/filters'

// Types
interface Moment {
	relativeTimeRounding(rounding: (value: number) => number): boolean
	relativeTimeThreshold: unknown
}

// Plugin
export default plugin({
	start({ cleanup }) {
		cleanup(
			getModules(
				withProps<Moment>('relativeTimeRounding', 'relativeTimeThreshold'),
				moment => {
					moment.relativeTimeRounding(Math.floor)
					cleanup(() => moment.relativeTimeRounding(Math.round))
				},
			),
		)
	},
})
