// Imports
import { Design } from '@valenced/discord/design'
import { onAnyFluxEventDispatched } from '@valenced/discord/flux'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { useEffect, useState } from 'react'
import { AppState, View } from 'react-native'
import { registerCommands } from '../../shared/commands'
import { findByProps } from '../../shared/modules'
import { read, settingsPage } from '../../shared/settings'
import { storeNamed } from '../../shared/stores'
import { choose, toast } from '../../shared/ui'
import { addToYouBar, useBarHeight, useStores } from '../../shared/youbar'
import type { ComponentProps, ComponentType, ReactNode } from 'react'

// Types
interface Settings {
	side: 'left' | 'right'
}

// Variables
const defaults: Settings = { side: 'left' }
const CHOICES = [
	{ label: '15 minutes', minutes: 15 },
	{ label: '30 minutes', minutes: 30 },
	{ label: '45 minutes', minutes: 45 },
	{ label: '1 hour', minutes: 60 },
	{ label: '2 hours', minutes: 120 },
]
const STORES = ['SelectedVoiceChannelStore']
const MINUTE = 60000
const ABOVE = 68
const listeners = new Set<() => void>()
let deadline = 0
let timer: ReturnType<typeof setTimeout> | undefined

// Functions
const inCall = () => !!storeNamed('SelectedVoiceChannelStore')?.getVoiceChannelId()

const minutesLeft = () => Math.max(1, Math.ceil((deadline - Date.now()) / MINUTE))

function refresh() {
	for (const listener of listeners) listener()
}

function stop() {
	deadline = 0
	clearTimeout(timer)
	refresh()
}

function check() {
	if (!deadline) return
	if (!inCall()) return stop()
	if (Date.now() < deadline) return

	stop()
	const voice = findByProps<{ selectVoiceChannel(channelId: string | null): void }>('selectVoiceChannel')
	if (!voice) return toast('Could not leave the call')
	voice.selectVoiceChannel(null)
	toast('Left the call', 'ClockIcon')
}

function start(minutes: number) {
	if (!inCall()) return toast('Join a call first')
	clearTimeout(timer)
	deadline = Date.now() + minutes * MINUTE
	timer = setTimeout(check, minutes * MINUTE)
	refresh()
	toast(`Leaving the call in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`, 'ClockIcon')
}

function open() {
	const options = CHOICES.map(({ label, minutes }) => ({ label, onPress: () => start(minutes) }))
	if (deadline)
		options.push({
			label: 'Turn off timer',
			onPress: () => {
				stop()
				toast('Timer off')
			},
		})
	choose('hang-up-timer', deadline ? `Hanging up in ${minutesLeft()} min` : 'Hang up in', options)
}

function Floating({ storage }: { storage: any }) {
	const { Button } = Design
	const IconButton = Design.IconButton as ComponentType<
		Omit<ComponentProps<typeof Design.IconButton>, 'icon'> & { icon: ReactNode }
	>
	storage.use()
	useStores(STORES)
	const height = useBarHeight()
	const [, setTick] = useState(0)

	useEffect(() => {
		const update = () => setTick(tick => tick + 1)
		listeners.add(update)
		const interval = setInterval(() => {
			check()
			update()
		}, 15000)
		return () => {
			listeners.delete(update)
			clearInterval(interval)
		}
	}, [])

	if (!inCall()) return null

	const { side } = read(storage, defaults)
	const Icon = lookupGeneratedIconComponent('ClockIcon' as never) as ComponentType<any> | undefined
	const label = deadline ? `Hang-up timer, ${minutesLeft()} minutes left` : 'Hang-up timer'

	return (
		<View
			pointerEvents="box-none"
			style={{ position: 'absolute', [side === 'right' ? 'right' : 'left']: 12, bottom: height + ABOVE }}
		>
			{Icon && !deadline ? (
				<IconButton size="lg" variant="secondary" icon={<Icon size="md" />} accessibilityLabel={label} onPress={open} />
			) : (
				<Button size="lg" variant="secondary" text={deadline ? `${minutesLeft()}m` : 'Timer'} accessibilityLabel={label} onPress={open} />
			)}
		</View>
	)
}

// Plugin
export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: defaults },
	start({ cleanup, jsonStorage, plugin }) {
		const state = AppState.addEventListener('change', check)
		cleanup(
			stop,
			() => state.remove(),
			onAnyFluxEventDispatched(payload => {
				if (deadline) Promise.resolve().then(check)
				return payload
			}),
			addToYouBar('hang-up-timer', <Floating key="hang-up-timer" storage={jsonStorage} />),
			registerCommands(
				[
					{
						name: 'hangup',
						description: 'Leave the call after some minutes',
						options: [{ name: 'minutes', description: 'How long to wait, or 0 to turn it off', required: true }],
						run: ({ minutes }) => {
							const value = Number(minutes)
							if (value === 0) {
								stop()
								toast('Timer off')
							} else if (Number.isInteger(value) && value > 0 && value <= 1440) start(value)
							else toast('Give a number of minutes, like 30')
						},
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage(defaults, [
		{ type: 'note', text: 'A timer button shows above the bottom bar while you are in a call. You can also type /hangup.' },
		{
			type: 'choice',
			key: 'side',
			label: 'Button side',
			options: [
				{ label: 'Left', value: 'left' },
				{ label: 'Right', value: 'right' },
			],
		},
	]),
})
