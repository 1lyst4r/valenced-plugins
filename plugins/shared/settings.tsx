// Imports
import Page from '@valenced/components/Page'
import { Design } from '@valenced/discord/design'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { choose } from './ui'
import type { JsonStorage } from '@valenced/json-storage'
import type { ReactNode } from 'react'

// Types
export type Field =
	| { type: 'section'; title: string }
	| { type: 'switch'; key: string; label: string; subLabel?: string }
	| { type: 'time'; key: string; label: string }
	| {
			type: 'text'
			key: string
			label: string
			placeholder?: string
			multiline?: boolean
			secure?: boolean
	  }
	| {
			type: 'choice'
			key: string
			label: string
			options: Array<{ label: string; value: string }>
	  }
	| { type: 'note'; text: string }

type Storage = JsonStorage<any>
type RowField = Extract<Field, { type: 'switch' | 'time' }>

// Variables
export const TIMES = Array.from({ length: 48 }, (_, index) => {
	const hours = String(Math.floor(index / 2)).padStart(2, '0')
	return `${hours}:${index % 2 ? '30' : '00'}`
})

// Functions
export const read = <S extends object>(storage: Storage, defaults: S): S => ({
	...defaults,
	...(storage.cache as Partial<S> | undefined),
})

export function write<S extends object>(
	storage: Storage,
	defaults: S,
	changes: Partial<S>,
) {
	return storage.set({ ...read(storage, defaults), ...changes }, true)
}

export function pickTime(key: string, title: string, onPick: (time: string) => void) {
	choose(
		key,
		title,
		TIMES.map(time => ({ label: time, onPress: () => onPick(time) })),
	)
}

export function settingsPage<S extends object>(
	defaults: S,
	fields: Field[],
	Extra?: (props: { storage: Storage; values: S }) => ReactNode,
) {
	return function SettingsComponent({
		api: { jsonStorage: storage },
	}: {
		api: { jsonStorage: any }
	}) {
		const { Stack, Text, TextArea, TextInput } = Design
		const { TableRadioGroup, TableRadioRow, TableRow, TableRowGroup, TableSwitchRow } = Design
		storage.use()
		const [, setVersion] = useState(0)
		const values = read(storage, defaults) as Record<string, any>
		const set = (key: string, value: unknown) => {
			write(storage, defaults, { [key]: value } as Partial<S>)
			setVersion(version => version + 1)
		}

		const row = (field: RowField) =>
			field.type === 'switch' ? (
				<TableSwitchRow
					key={field.key}
					label={field.label}
					subLabel={field.subLabel}
					value={!!values[field.key]}
					onValueChange={value => set(field.key, value)}
				/>
			) : (
				<TableRow
					key={field.key}
					label={field.label}
					subLabel={String(values[field.key] ?? '')}
					arrow
					onPress={() => pickTime(`time-${field.key}`, field.label, time => set(field.key, time))}
				/>
			)

		const blocks: ReactNode[] = []
		let title: string | undefined
		let rows: RowField[] = []
		const flush = () => {
			if (rows.length)
				blocks.push(
					<TableRowGroup key={`group-${blocks.length}`} title={title}>
						{rows.map(row)}
					</TableRowGroup>,
				)
			rows = []
			title = undefined
		}

		for (const [index, field] of fields.entries()) {
			if (field.type === 'switch' || field.type === 'time') {
				rows.push(field)
				continue
			}
			flush()
			if (field.type === 'section') title = field.title
			else if (field.type === 'note')
				blocks.push(
					<Text key={index} variant="body-sm/normal" color="text-muted">
						{field.text}
					</Text>,
				)
			else if (field.type === 'choice')
				blocks.push(
					<TableRadioGroup
						key={field.key}
						title={field.label}
						defaultValue={values[field.key]}
						onChange={(value: string) => set(field.key, value)}
					>
						{field.options.map(option => (
							<TableRadioRow key={option.value} label={option.label} value={option.value} />
						))}
					</TableRadioGroup>,
				)
			else {
				const Input = field.multiline ? TextArea : TextInput
				blocks.push(
					<Input
						key={field.key}
						label={field.label}
						placeholder={field.placeholder}
						secureTextEntry={field.secure}
						defaultValue={String(values[field.key] ?? '')}
						onChange={(value: string) => set(field.key, value)}
					/>,
				)
			}
		}
		flush()

		return (
			<Page>
				<ScrollView keyboardShouldPersistTaps="handled">
					<Stack spacing={16}>
						{blocks}
						{Extra && <Extra storage={storage} values={values as S} />}
					</Stack>
				</ScrollView>
			</Page>
		)
	}
}

export const list = (value: string) =>
	value
		.split(/[,\n]/)
		.map(entry => entry.trim().toLowerCase())
		.filter(Boolean)
