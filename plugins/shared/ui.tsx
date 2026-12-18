// Imports
import { AlertActionCreators, ToastActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Clipboard } from '@valenced/externals/react-native-clipboard'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { ScrollView } from 'react-native'

// Types
export interface AlertAction {
	text: string
	variant?: 'primary' | 'secondary' | 'destructive'
	onPress?(): void
}

// Variables
let toastId = 0

// Functions
export function prompt(
	key: string,
	title: string,
	initial: string,
	onSubmit: (value: string) => void,
) {
	const { AlertModal, AlertActionButton, TextInput } = Design
	let value = initial

	AlertActionCreators.openAlert(
		key,
		<AlertModal
			title={title}
			extraContent={
				<TextInput
					defaultValue={initial}
					onChange={(next: string) => {
						value = next
					}}
				/>
			}
			actions={
				<>
					<AlertActionButton
						text="Save"
						variant="primary"
						onPress={() => onSubmit(value)}
					/>
					<AlertActionButton text="Cancel" variant="secondary" />
				</>
			}
		/>,
	)
}

export function choose(
	key: string,
	title: string,
	options: Array<{ label: string; onPress(): void }>,
) {
	const { AlertModal, AlertActionButton, TableRow, TableRowGroup } = Design

	AlertActionCreators.openAlert(
		key,
		<AlertModal
			title={title}
			extraContent={
				<ScrollView style={{ maxHeight: 360 }}>
					<TableRowGroup>
						{options.map((option, index) => (
							<TableRow
								key={index}
								label={option.label}
								onPress={() => {
									AlertActionCreators.dismissAlert(key)
									setTimeout(() => option.onPress(), 300)
								}}
							/>
						))}
					</TableRowGroup>
				</ScrollView>
			}
			actions={<AlertActionButton text="Cancel" variant="secondary" />}
		/>,
	)
}

export function toast(text: string, icon?: string) {
	ToastActionCreators.open(`toast-${toastId++}`, {
		text,
		icon: icon ? lookupGeneratedIconComponent(icon as never) : undefined,
	})
}

export function copy(text: string, what = 'Copied') {
	Clipboard.setString(text)
	toast(what, 'CopyIcon')
}

export function alert(
	key: string,
	title: string,
	content: string,
	actions: AlertAction[] = [{ text: 'Close', variant: 'primary' }],
	onDismiss?: () => void,
) {
	const { AlertModal, AlertActionButton, Text } = Design

	AlertActionCreators.openAlert(
		key,
		<AlertModal
			title={title}
			extraContent={
				<ScrollView style={{ maxHeight: 360 }}>
					<Text variant="body-sm/normal" selectable>
						{content}
					</Text>
				</ScrollView>
			}
			actions={
				<>
					{actions.map(action => (
						<AlertActionButton
							key={action.text}
							text={action.text}
							variant={action.variant ?? 'secondary'}
							onPress={action.onPress}
						/>
					))}
				</>
			}
		/>,
		onDismiss,
	)
}
