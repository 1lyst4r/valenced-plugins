// Imports
import Page from '@valenced/components/Page'
import { Design } from '@valenced/discord/design'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import type { JsonStorage } from '@valenced/json-storage'
import type { ReactNode } from 'react'

// Types
export type Field =
	| { type: 'switch'; key: string; label: string; subLabel?: string }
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
		const { TableRadioGroup, TableRadioRow, TableRowGroup, TableSwitchRow } =
			Design
		storage.use()
		const [, setVersion] = useState(0)
		const values = read(storage, defaults) as Record<string, any>
		const set = (key: string, value: unknown) => {
			write(storage, defaults, { [key]: value } as Partial<S>)
			setVersion(version => version + 1)
		}

		return (
			<Page>
				<ScrollView keyboardShouldPersistTaps="handled">
					<Stack spacing={16}>
						{fields.map((field, index) => {
							if (field.type === 'note')
								return (
									<Text key={index} variant="text-sm/normal">
										{field.text}
									</Text>
								)

							if (field.type === 'switch')
								return (
									<TableRowGroup key={field.key}>
										<TableSwitchRow
											label={field.label}
											subLabel={field.subLabel}
											value={!!values[field.key]}
											onValueChange={value => set(field.key, value)}
										/>
									</TableRowGroup>
								)

							if (field.type === 'choice')
								return (
									<TableRadioGroup
										key={field.key}
										title={field.label}
										defaultValue={values[field.key]}
										onChange={(value: string) => set(field.key, value)}
									>
										{field.options.map(option => (
											<TableRadioRow
												key={option.value}
												label={option.label}
												value={option.value}
											/>
										))}
									</TableRadioGroup>
								)

							const Input = field.multiline ? TextArea : TextInput
							return (
								<Input
									key={field.key}
									label={field.label}
									placeholder={field.placeholder}
									secureTextEntry={field.secure}
									defaultValue={String(values[field.key] ?? '')}
									onChange={(value: string) => set(field.key, value)}
								/>
							)
						})}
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
