// Imports
import { ActionSheetActionCreators } from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import { withName, withProps } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { Children, cloneElement, isValidElement } from 'react'
import type { ReactNode } from 'react'
import type { SharedApi } from '../shared'

// Variables
let lib: SharedApi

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

const label = (quest: VideoQuest) => `Video length: ${clock(quest.seconds)}`

const questIn = (props: any) => videoQuest(props?.quest ?? props?.creative?.quest)

function addItem(result: unknown, quest: VideoQuest) {
	if (!isValidElement<{ items?: unknown }>(result)) return result
	const items = result.props.items
	if (!Array.isArray(items) || !Array.isArray(items[0])) return result
	if (items[0].some((item: any) => item?.key === 'quest-length')) return result
	const item = { key: 'quest-length', label: label(quest), action: () => {} }
	return cloneElement(result, { items: [[...items[0], item], ...items.slice(1)] } as never)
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
			key="quest-length"
			label={label(quest)}
			onPress={() => ActionSheetActionCreators.hideActionSheet()}
		/>,
	)
	return cloneElement(result, {}, ...groups)
}

// Plugin
export default plugin({
	start({ shared, cleanup }) {
		lib = shared
		const menus: Array<[string, (result: unknown, quest: VideoQuest) => unknown]> = [
			['QuestContextMenu', addItem],
			['QuestDockContextMenuActionSheet', addRow],
		]

		for (const [name, add] of menus) {
			const patch = (target: any, key: string) =>
				cleanup(
					instead(target, key, function (this: unknown, args: any[], original: any) {
						const result = Reflect.apply(original, this, args)
						try {
							const quest = questIn(args[0])
							return quest ? add(result, quest) : result
						} catch {
							return result
						}
					}),
				)

			cleanup(
				getModules(
					withProps<{ type: unknown }>('type'),
					memo => {
						if ((memo as any)?.type?.name === name) patch(memo, 'type')
					},
					{ max: Infinity },
				),
				getModules(
					withName<(props: any) => unknown>(name),
					found => {
						const module = found as unknown as { default?: unknown }
						if (typeof module.default === 'function') patch(module, 'default')
					},
					{ returnNamespace: true, max: Infinity },
				),
			)
		}
	},
	SettingsComponent: props => props.api.shared.settings.settingsPage({}, [{ type: 'note', text: 'Open the ... menu on any video quest to see its length.' }], () => (
		<Design.Text variant="body-md/medium">{describe()}</Design.Text>
	))(props),
})
