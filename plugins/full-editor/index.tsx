// Imports
import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { ReactNativeSafeAreaContext } from '@valenced/externals/react-native-safe-area-context'
import { getModules } from '@valenced/modules/finders'
import { createFilterGenerator } from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { useEffect, useRef, useState } from 'react'
import { BackHandler, KeyboardAvoidingView, ScrollView, TextInput, View } from 'react-native'
import type { SharedApi } from '../shared'

// Types
interface Box {
	getText?(): string
	clearText?(): void
	insertText?(text: string): void
}

interface Ref {
	current?: Box | null
}

interface Modals {
	pushModal(options: unknown): void
	popModal(key: string): void
}

// Variables
let lib: SharedApi
const KEY = '1lyst4r.full-editor'
const DRAFT = 0
const NITRO = 2
const boxes = new Map<string, Ref>()
let useStyles: (() => Record<string, any>) | undefined
let writes = 0

// Functions
function findRef(node: any, depth = 0): Ref | undefined {
	if (!node || typeof node !== 'object' || depth > 30) return
	if (Array.isArray(node)) {
		for (const child of node) {
			const ref = findRef(child, depth + 1)
			if (ref) return ref
		}
		return
	}
	const ref = node.props?.chatInputRef
	if (ref && typeof ref === 'object' && 'current' in ref) return ref
	return findRef(node.props?.children, depth + 1)
}

function watchChatInput() {
	const named = createFilterGenerator(
		([name]: [string], _id: unknown, exports: any) =>
			typeof exports?.type === 'function' && (exports.type.displayName ?? exports.type.name) === name,
		([name]: [string]) => `${KEY}.memo:${name}`,
	)
	let unpatch: (() => void) | undefined

	const stop = getModules(named('ChatInput'), (input: any) => {
		unpatch = instead(input, 'type', function (this: unknown, args: any[], original: any) {
			const tree = Reflect.apply(original, this, args)
			try {
				const ref = findRef(tree) ?? args[0]?.chatInputRef
				const channelId = args[0]?.channel?.id ?? args[0]?.channelId ?? lib.stores.SelectedChannelStore().getChannelId()
				if (ref && channelId) boxes.set(channelId, ref)
			} catch {}
			return tree
		}) as () => void
	})

	return () => {
		stop()
		unpatch?.()
		boxes.clear()
	}
}

function boxText(channelId: string): string {
	const shown = boxes.get(channelId)?.current?.getText?.()
	if (typeof shown === 'string') return shown
	return lib.stores.storeNamed('DraftStore')?.getDraft?.(channelId, DRAFT) ?? ''
}

function fillBox(channelId: string, text: string) {
	const box = boxes.get(channelId)?.current
	const save = () => lib.ui.copy(text, 'Copied. Paste it into the chat box')
	if (!box?.clearText || !box.insertText) {
		if (text) save()
		return
	}
	const write = ++writes
	box.clearText()
	if (!text) return
	box.insertText(text)
	setTimeout(() => {
		if (write === writes && box.getText?.() === '') save()
	}, 500)
}

const modals = () => lib.modules.findByProps<Modals>('pushModal', 'popModal')
const close = () => modals()?.popModal(KEY)

function preview(text: string) {
	try {
		return lib.modules.findByProps<{ parse(text: string): any }>('parse', 'parseTopic')?.parse(text) ?? text
	} catch {
		return text
	}
}

function styles() {
	useStyles ??= Design.createStyles({
		screen: { flex: 1, backgroundColor: Tokens.default.colors.BACKGROUND_BASE_LOW },
		input: {
			flex: 1,
			padding: 16,
			fontSize: 16,
			textAlignVertical: 'top',
			color: Tokens.default.colors.TEXT_DEFAULT,
		},
	}) as () => Record<string, any>
	return useStyles!()
}

function Editor({ channelId }: { channelId: string }) {
	const { Button, Text } = Design
	const style = styles()
	const insets = ReactNativeSafeAreaContext.useSafeAreaInsets()
	const [text, setText] = useState(boxText(channelId))
	const [previewing, setPreviewing] = useState(false)
	const latest = useRef(text)
	const first = useRef(text)
	const selection = useRef({ start: text.length, end: text.length })
	const input = useRef<any>(null)
	const limit = (lib.stores.UserStore().getCurrentUser() as any)?.premiumType === NITRO ? 4000 : 2000

	const change = (next: string) => {
		latest.current = next
		setText(next)
	}

	const select = (start: number, end: number) => {
		selection.current = { start, end }
		setTimeout(() => input.current?.setSelection?.(start, end), 0)
	}

	const wrap = (before: string, after: string) => {
		const { start, end } = selection.current
		const now = latest.current
		change(now.slice(0, start) + before + now.slice(start, end) + after + now.slice(end))
		select(start + before.length, end + before.length)
	}

	const code = () => {
		const { start, end } = selection.current
		if (latest.current.slice(start, end).includes('\n')) wrap('```\n', '\n```')
		else wrap('`', '`')
	}

	const prefix = (mark: string) => {
		const { start, end } = selection.current
		const now = latest.current
		const line = start > 0 ? now.lastIndexOf('\n', start - 1) + 1 : 0
		change(now.slice(0, line) + mark + now.slice(line))
		select(start + mark.length, end + mark.length)
	}

	useEffect(() => {
		const back = BackHandler.addEventListener('hardwareBackPress', () => {
			close()
			return true
		})
		return () => {
			back.remove()
			if (latest.current !== first.current) fillBox(channelId, latest.current)
		}
	}, [])

	const tools = [
		['Heading', () => prefix('## ')],
		['Bold', () => wrap('**', '**')],
		['Italic', () => wrap('*', '*')],
		['List', () => prefix('- ')],
		['Quote', () => prefix('> ')],
		['Code', code],
		['Spoiler', () => wrap('||', '||')],
	] as const

	return (
		<View style={[style.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
			<KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
					<Button size="sm" variant="secondary" text={previewing ? 'Edit' : 'Preview'} onPress={() => setPreviewing(!previewing)} />
					<View style={{ flex: 1, alignItems: 'center' }}>
						<Text variant="body-md/semibold" lineClamp={1}>{lib.stores.channelName(channelId)}</Text>
						<Text variant="body-xs/normal" color={text.length > limit ? 'text-feedback-critical' : 'text-muted'}>
							{`${text.length} / ${limit}`}
						</Text>
					</View>
					<Button size="sm" variant="primary" text="Done" onPress={close} />
				</View>
				{!previewing && (
					<ScrollView horizontal keyboardShouldPersistTaps="always" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }}>
						{tools.map(([name, onPress]) => (
							<Button key={name} size="sm" variant="secondary" text={name} onPress={onPress} />
						))}
					</ScrollView>
				)}
				{previewing ? (
					<ScrollView contentContainerStyle={{ padding: 16 }}>
						<Text variant="body-md/normal">{preview(text)}</Text>
					</ScrollView>
				) : (
					<TextInput
						ref={input}
						style={style.input}
						multiline
						autoFocus
						value={text}
						onChangeText={change}
						onSelectionChange={event => {
							selection.current = event.nativeEvent.selection
						}}
						placeholder="Write your message"
						placeholderTextColor="#80848e"
						accessibilityLabel="Message"
					/>
				)}
			</KeyboardAvoidingView>
		</View>
	)
}

function open() {
	const channelId = lib.stores.SelectedChannelStore().getChannelId()
	if (!channelId) return lib.ui.toast('Open a channel or DM first')
	const actions = modals()
	if (!actions) return lib.ui.toast('The editor could not open')
	actions.pushModal({
		key: KEY,
		modal: {
			key: KEY,
			modal: Editor,
			props: { channelId },
			animation: 'slide-up',
			shouldPersistUnderModals: false,
			closable: true,
		},
	})
}

function EditorIcon(props: any) {
	const Icon = lookupGeneratedIconComponent('PencilIcon' as never) as any
	return Icon ? <Icon {...props} /> : <Design.Text variant="body-md/semibold">Aa</Design.Text>
}

// Plugin
export default plugin({
	start({ shared, cleanup }) {
		lib = shared
		cleanup(
			watchChatInput(),
			lib.chatbar.addChatButton({ key: KEY, label: 'Full-screen editor', Icon: EditorIcon, onPress: open }),
			close,
		)
	},
})
