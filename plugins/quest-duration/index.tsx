// Imports
import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withName } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { Children, cloneElement, isValidElement } from 'react'
import { registerCommands } from '../../shared/commands'
import { settingsPage } from '../../shared/settings'
import { alert } from '../../shared/ui'
import type { ReactNode } from 'react'

// Types
interface VideoQuest {
	name: string
	seconds: number
}

// Functions
const clock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`

function videoQuest(quest: any): VideoQuest | undefined {
	const config = quest?.config
	const tasks = (
		config?.taskConfigV2 ??
		config?.task_config_v2 ??
		config?.taskConfig ??
		config?.task_config
	)?.tasks
	const task = tasks?.WATCH_VIDEO_ON_MOBILE ?? tasks?.WATCH_VIDEO
	if (!task?.target) return
	return {
		name: config.messages?.questName ?? config.messages?.quest_name ?? 'Quest',
		seconds: Number(task.target),
	}
}

function videoQuests() {
	const quests = (Stores as unknown as Record<string, any>).QuestsStore?.quests
	const entries: any[] =
		typeof quests?.values === 'function' ? [...quests.values()] : Object.values(quests ?? {})
	return entries.flatMap(quest => {
		const expires = Date.parse(quest?.config?.expiresAt ?? quest?.config?.expires_at ?? '')
		if (expires < Date.now()) return []
		return videoQuest(quest) ?? []
	})
}

const describe = () => {
	const quests = videoQuests()
	return quests.length
		? quests.map(quest => `${clock(quest.seconds)}  ${quest.name}`).join('\n')
		: 'No video quests loaded. Open the Quests screen first.'
}

function addRow(result: unknown, quest: VideoQuest) {
	if (!isValidElement<{ children?: ReactNode }>(result)) return result
	const groups = Children.toArray(result.props.children)
	const index = groups.findIndex(
		group => isValidElement<{ hasIcons?: boolean }>(group) && group.props.hasIcons === true,
	)
	const group = groups[index]
	if (!isValidElement<{ children?: ReactNode }>(group)) return result

	const { ActionSheetRow } = Design
	groups[index] = cloneElement(
		group,
		{},
		group.props.children,
		<ActionSheetRow
			key="ported-quest-length"
			label={`Watch time: ${clock(quest.seconds)}`}
			onPress={() => ActionSheetActionCreators.hideActionSheet()}
		/>,
	)
	return cloneElement(result, {}, ...groups)
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		let unpatch: (() => void) | undefined

		cleanup(
			getModules(
				withName<(props: any) => unknown>('QuestDockContextMenuActionSheet'),
				found => {
					const module = found as unknown as { default: (props: any) => unknown }
					unpatch = instead(module, 'default', (args, original) => {
						const result = Reflect.apply(original, undefined, args)
						const props = (args as unknown as [any])[0]
						const quest = videoQuest(props?.quest ?? props?.creative?.quest)
						return quest ? addRow(result, quest) : result
					})
				},
				{ returnNamespace: true },
			),
			() => unpatch?.(),
			registerCommands(
				[
					{
						name: 'quests',
						description: 'Show how long each video quest really is',
						run: () => alert('ported-quest-length', 'Video quests', describe()),
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
	SettingsComponent: settingsPage({}, [], () => (
		<Design.Text variant="text-md/medium">{describe()}</Design.Text>
	)),
})
