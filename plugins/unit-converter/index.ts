// Imports
import { appendText, onMessageRow } from '../../shared/rows'
import { read, settingsPage } from '../../shared/settings'

// Types
interface Settings {
	system: 'metric' | 'imperial'
}

type Conversion = [pattern: string, unit: string, convert: (value: number) => number]

// Variables
const defaults: Settings = { system: 'metric' }

const conversions: Record<Settings['system'], Conversion[]> = {
	metric: [
		['mph', 'km/h', value => value * 1.609344],
		['miles?|mi', 'km', value => value * 1.609344],
		['feet|foot|ft', 'm', value => value * 0.3048],
		['inch|inches', 'cm', value => value * 2.54],
		['lbs?|pounds', 'kg', value => value * 0.45359237],
		['°\\s?F|℉|F', '°C', value => ((value - 32) * 5) / 9],
	],
	imperial: [
		['km\\/h|kph|kmh', 'mph', value => value / 1.609344],
		['km|kilomet(?:er|re)s?', 'mi', value => value / 1.609344],
		['met(?:er|re)s?', 'ft', value => value / 0.3048],
		['cm', 'in', value => value / 2.54],
		['kg|kilos?', 'lb', value => value / 0.45359237],
		['°\\s?C|℃|C', '°F', value => (value * 9) / 5 + 32],
	],
}

// Functions
function convert(text: string, system: Settings['system']) {
	const plain = text.replace(/```[\s\S]*?```|`[^`]*`|https?:\/\/\S+|<[^>]+>/g, ' ')
	const results: string[] = []

	for (const [pattern, unit, calculate] of conversions[system]) {
		const regex = new RegExp(`(?:^|[\\s(])(-?\\d+(?:\\.\\d+)?)\\s?(?:${pattern})(?=$|[\\s).,!?])`, 'g')
		for (const match of plain.matchAll(regex)) {
			const converted = calculate(Number(match[1]))
			results.push(`${match[0].replace(/^[\s(]/, '')} = ${Math.round(converted * 10) / 10} ${unit}`)
		}
	}

	return results.slice(0, 5)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		cleanup(
			onMessageRow(
				(row, record) => {
					if (!record.content) return row
					const results = convert(record.content, read(jsonStorage, defaults).system)
					return results.length ? appendText(row, `\n(${results.join(', ')})`) : row
				},
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{
			type: 'choice',
			key: 'system',
			label: 'Convert to',
			options: [
				{ label: 'Metric', value: 'metric' },
				{ label: 'Imperial', value: 'imperial' },
			],
		},
	]),
})
