/// <reference types="@valenced/themes-api" />

// Imports
import { getJsonStorage, pluginStoragePathFor } from '@valenced/json-storage'
import Page from '@valenced/components/Page'
import { Design } from '@valenced/discord/design'
import { Pressable, ScrollView, View } from 'react-native'
import type { JsonStorage } from '@valenced/json-storage'

// Types
interface Settings {
	color: string
	strength: 'soft' | 'strong'
}

// Variables
const defaults: Settings = { color: '#5865f2', strength: 'soft' }
let storage: JsonStorage<Settings>

const SWATCHES = [
	['Blurple', '#5865f2'],
	['Red', '#ed4245'],
	['Orange', '#f57731'],
	['Yellow', '#fee75c'],
	['Green', '#57f287'],
	['Teal', '#1abc9c'],
	['Blue', '#3498db'],
	['Purple', '#9b59b6'],
	['Pink', '#eb459e'],
	['Gray', '#99aab5'],
] as const

const STEPS = [
	'1. Pick a color below.',
	'2. Open Discord settings, then Appearance, and choose "Generated Theme".',
	'3. After changing the color, close and reopen Discord to see it.',
].join('\n')

// Functions
const read = <S extends object>(store: JsonStorage<S>, fallback: S): S => ({ ...fallback, ...(store.cache as Partial<S> | undefined) })

const write = <S extends object>(store: JsonStorage<S>, fallback: S, changes: Partial<S>) =>
	store.set({ ...read(store, fallback), ...changes }, true)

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

		themes.registerGroup('theme-generator', {
			name: 'Generated',
			description: 'Built from the color in Theme Generator settings',
		})

		themes.registerTheme('theme-generator', 'generated', {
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
	SettingsComponent: ThemeSettings,
})

function Swatch({ name, color, selected, onPress }: { name: string; color: string; selected: boolean; onPress(): void }) {
	return (
		<Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected }} onPress={onPress}>
			<View
				style={{
					width: 40,
					height: 40,
					margin: 6,
					borderRadius: 20,
					backgroundColor: color,
					borderWidth: selected ? 3 : 0,
					borderColor: '#ffffff',
				}}
			/>
		</Pressable>
	)
}

function ThemeSettings() {
	const { Stack, Text, TextInput, TableRadioGroup, TableRadioRow, TableRowGroup } = Design
	const storage = openStorage()
	storage.use()
	const settings = read(storage, defaults)
	const accent = toHsl(settings.color) ?? toHsl(defaults.color)!
	const tint = accent.s * (settings.strength === 'strong' ? 0.5 : 0.22)
	const set = (changes: Partial<Settings>) => write(storage, defaults, changes)

	return (
		<Page>
			<ScrollView keyboardShouldPersistTaps="handled">
				<Stack spacing={16}>
					<Text variant="body-sm/normal" color="text-muted">
						{STEPS}
					</Text>
					<TableRowGroup title="Color">
						<View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 8 }}>
							{SWATCHES.map(([name, color]) => (
								<Swatch
									key={color}
									name={name}
									color={color}
									selected={settings.color.toLowerCase() === color}
									onPress={() => set({ color })}
								/>
							))}
						</View>
					</TableRowGroup>
					<TextInput
						label="Or type a color code"
						placeholder="#5865f2"
						defaultValue={settings.color}
						onChange={(value: string) => {
							const code = value.trim().replace(/^#?/, '#')
							if (/^#[0-9a-f]{6}$/i.test(code)) set({ color: code.toLowerCase() })
						}}
					/>
					<TableRadioGroup
						title="Background tint"
						defaultValue={settings.strength}
						onChange={(strength: Settings['strength']) => set({ strength })}
					>
						<TableRadioRow label="Soft" value="soft" />
						<TableRadioRow label="Strong" value="strong" />
					</TableRadioGroup>
					<TableRowGroup title="Preview">
						<View style={{ flexDirection: 'row', padding: 12, gap: 12 }}>
							<View style={{ flex: 1, height: 56, borderRadius: 12, backgroundColor: toHex(accent.h, tint, 0.16) }} />
							<View style={{ flex: 1, height: 56, borderRadius: 12, backgroundColor: toHex(accent.h, tint, 0.24) }} />
							<View style={{ flex: 1, height: 56, borderRadius: 12, backgroundColor: toHex(accent.h, accent.s, accent.l) }} />
						</View>
					</TableRowGroup>
				</Stack>
			</ScrollView>
		</Page>
	)
}
