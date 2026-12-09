/// <reference types="@valenced/themes-api" />

// Imports
import { getJsonStorage, pluginStoragePathFor } from '@valenced/json-storage'
import { createElement } from 'react'
import { read, settingsPage } from '../../shared/settings'
import type { JsonStorage } from '@valenced/json-storage'

// Types
interface Settings {
	color: string
	strength: 'soft' | 'strong'
}

// Variables
const defaults: Settings = { color: '#5865f2', strength: 'soft' }
let storage: JsonStorage<Settings>

const ThemeSettings = settingsPage(defaults, [
	{ type: 'text', key: 'color', label: 'Accent color', placeholder: '#5865f2' },
	{
		type: 'choice',
		key: 'strength',
		label: 'Background tint',
		options: [
			{ label: 'Soft', value: 'soft' },
			{ label: 'Strong', value: 'strong' },
		],
	},
	{ type: 'note', text: 'Pick "Generated Theme" in the theme settings. Reload Discord after changing the color.' },
])

// Functions
const openStorage = () =>
	(storage ??= getJsonStorage<Settings>(
		pluginStoragePathFor('1lyst4r.theme-generator', 'theme.json'),
		{ default: defaults, load: true },
	))

function toHsl(hex: string) {
	const match = /^#?([0-9a-f]{6})/i.exec(hex.trim())
	if (!match) return null
	const value = Number.parseInt(match[1]!, 16)
	const r = ((value >> 16) & 255) / 255
	const g = ((value >> 8) & 255) / 255
	const b = (value & 255) / 255
	const max = Math.max(r, g, b)
	const min = Math.min(r, g, b)
	const l = (max + min) / 2
	const d = max - min
	if (!d) return { h: 0, s: 0, l }
	const s = d / (1 - Math.abs(2 * l - 1))
	const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
	return { h: h * 60, s, l }
}

function toHex(h: number, s: number, l: number) {
	const channel = (n: number) => {
		const k = (n + h / 30) % 12
		const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
		return Math.round(value * 255)
			.toString(16)
			.padStart(2, '0')
	}
	return `#${channel(0)}${channel(8)}${channel(4)}`
}

// Plugin
export default plugin({
	preInit({ themes }) {
		openStorage()

		themes.registerGroup('ported', {
			name: 'Generated',
			description: 'Built from the color in Theme Generator settings',
		})

		themes.registerTheme('ported', 'generated', {
			name: 'Generated Theme',
			getColors: discord => {
				const settings = read(openStorage(), defaults)
				const accent = toHsl(settings.color) ?? toHsl(defaults.color)!
				const tint = accent.s * (settings.strength === 'strong' ? 0.5 : 0.22)
				const raw: Record<string, string> = {}

				for (const [name, color] of Object.entries(discord.raw)) {
					const hsl = toHsl(color)
					if (!hsl || color.length > 7) continue
					if (name.startsWith('BRAND_')) raw[name] = toHex(accent.h, accent.s, hsl.l)
					else if (/^(PRIMARY|NEUTRAL|PLUM)_/.test(name)) raw[name] = toHex(accent.h, tint, hsl.l)
				}

				return { raw }
			},
		})
	},
	SettingsComponent: () => createElement(ThemeSettings, { api: { jsonStorage: openStorage() } }),
})
