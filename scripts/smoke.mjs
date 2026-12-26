import { readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const ME = '100000000000000001'
const FRIEND = '100000000000000002'
const CHANNEL = '200000000000000001'
const GUILD = '300000000000000001'

function load(name) {
	const log = { errors: [], toasts: [], alerts: [], requests: [], fetches: [], dispatched: [], sent: [], local: [], copied: [], inserted: [], profiles: [], shared: [], loaded: [], sheets: [] }
	const timers = []
	const handlers = {}
	const anyHandlers = []
	const avatars = {
		getUserAvatarURL: user => `https://cdn.discordapp.com/avatars/${user.id}/face.png`,
		getUserAvatarSource: user => ({ uri: `https://cdn.discordapp.com/avatars/${user.id}/face.png` }),
	}
	const media = {
		muted: false,
		deaf: false,
		video: true,
		isSelfMute() {
			return this.muted
		},
		isSelfDeaf() {
			return this.deaf
		},
		isVideoEnabled() {
			return this.video
		},
		addChangeListener(listener) {
			this.listener = listener
		},
		removeChangeListener() {},
	}
	const unpatched = []
	const effects = []
	const intervals = []
	const appState = []
	const pushed = []
	class MessagesHandlers {
		constructor() {
			this.taps = []
			this.handleTapMessage = event => this.taps.push(event.nativeEvent.messageId)
		}
		get params() {
			return {}
		}
	}
	const boxed = { text: '', getText: () => boxed.text, clearText: () => (boxed.text = ''), insertText: text => (boxed.text += text) }
	const chatInput = { type: () => jsx('Input', { children: jsx('Accessory', { chatInputRef: { current: boxed } }) }) }
	let voice = null

	const patch = kind => (parent, key, hook) => {
		const original = parent[key]
		assert.equal(typeof original, 'function', `patch target ${String(key)} is missing`)
		parent[key] = function (...args) {
			if (kind === 'instead') return hook.call(this, args, original)
			if (kind === 'before') return original.apply(this, hook(args) ?? args)
			return hook(original.apply(this, args))
		}
		const undo = () => {
			parent[key] = original
		}
		unpatched.push(undo)
		return undo
	}

	const users = {
		[ME]: { id: ME, username: 'me', globalName: 'Me', discriminator: '0' },
		[FRIEND]: { id: FRIEND, username: 'pal', globalName: 'Pal', discriminator: '0' },
	}
	const channel = { id: CHANNEL, guild_id: GUILD, name: 'general', type: 0 }
	const guild = { id: GUILD, name: 'Server' }
	const messages = {}
	const channels = { [CHANNEL]: channel }

	const Stores = {
		UserStore: { getUser: id => users[id], getCurrentUser: () => users[ME] },
		ChannelStore: { getChannel: id => channels[id] },
		MediaEngineStore: media,
		SelectedVoiceChannelStore: { getVoiceChannelId: () => voice },
		GuildStore: { getGuild: id => (id === GUILD ? guild : undefined), getGuilds: () => ({ [GUILD]: guild }) },
		MessageStore: { getMessage: (_, id) => messages[id] },
		SelectedChannelStore: { getChannelId: () => 'other', getVoiceChannelId: () => null },
		RelationshipStore: { getPendingCount: () => 4, isBlocked: () => false, isFriend: id => id !== 'stranger' },
		MessageRequestStore: { getMessageRequestsCount: () => 2 },
		LocalActivityStore: {
			getActivities: () => [{ name: 'Spotify', type: 2 }, { name: 'Chess', type: 0 }],
			getPrimaryActivity: () => ({ name: 'Chess', type: 0 }),
		},
		UserGuildSettingsStore: { isMuted: () => false },
	}

	const ActionSheet = 'ActionSheet'
	const Group = 'Group'
	const ActionSheetRow = Object.assign(() => null, { Group, Icon: 'Icon' })
	const Design = new Proxy(
		{ ActionSheet, ActionSheetRow, createStyles: styles => () => styles },
		{ get: (target, key) => target[key] ?? String(key) },
	)

	const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
	const hooks = new Map()

	const sheet = {
		default: () =>
			jsx('Wrapper', {
				children: jsx(ActionSheet, {
					children: [jsx('NativeGroup', { children: [jsx('NativeRow', { label: 'Delete Message', variant: 'danger' }), jsx('NativeRow', { label: 'Remove Embeds', native: true })] })],
				}),
			}),
	}
	const sent = log.sent
	const pressed = []
	const paths = {
		'modules/emoji_picker/EmojiPickerUtils.tsx': { useEmojiCategories: () => [] },
		'modules/user_profile/native/showUserProfileActionSheet.tsx': { default: args => log.profiles.push(args) },
		'modules/main_tabs_v2/native/tabs/messages/items/channel/MessagesItemChannelContent.tsx': {
			default: () =>
				jsx('Row', {
					children: [
						jsx('NameBox', { style: [{ flexDirection: 'row' }, { flex: 1, minWidth: 0 }], children: [jsx('Name', {}), jsx('Tag', {})] }),
						jsx('Time', {}),
					],
				}),
		},
		'modules/main_tabs_v2/native/channel/header/PrivateChannelButtons.tsx': { default: { type: () => jsx('Buttons', { children: jsx('Call', {}) }) } },
		'modules/chat_input/native/action_buttons/ChatInputRightActions.tsx': {
			default: { type: () => jsx('Right', { children: jsx('Row', { children: [jsx('Emoji', {})] }) }) },
		},
		'modules/chat_input/native/action_buttons/ChatInputActionButton.tsx': { default: 'ActionButton' },
		'modules/chat_input/native/accessories/ChatInputExpressionButton.tsx': {
			default: { type: props => jsx('Smiley', { onPress: () => props.onPress() }) },
		},
		'utils/EmojiUtils.tsx': {
			default: {
				getEmojiUnavailableReasons: ({ categoryEmojis }) => ({
					emojisUnfiltered: categoryEmojis,
					emojisDisabled: new Set(categoryEmojis.filter(emoji => emoji.name === 'locked').map(emoji => emoji.id)),
				}),
			},
		},
		'modules/emojis/UnicodeEmojis.tsx': {
			default: { getCategories: () => ['people'], getByCategory: () => [{ name: 'smile', uniqueName: 'smile', surrogates: '😄', url: 'smile.png' }] },
		},
		'modules/stickers/StickerSendability.tsx': { isSendableSticker: () => true },
		'modules/messages/native/MessagesHandlers.tsx': { MessagesHandlers },
		'modules/guilds_bar/native/utils/getGuildsBarGuildMenuItems.tsx': { default: guildId => [{ label: 'Mark As Read', guildId }] },
		'modules/guilds_bar/native/GuildsBarGuildMenu.tsx': {},
		'modules/toast/native/AppToastContainer.tsx': { default: () => jsx('Toasts', {}) },
		'modules/channel/native/ChannelLongPressActionSheet.tsx': {
			default: props => jsx(() => jsx(ActionSheet, { children: [jsx(Group, {})] }), props),
		},
		'modules/user_profile/native/UserProfileOverflowMenu.tsx': {
			default: () => jsx('Menu', { children: jsx('ContextMenu', { items: [[{ key: 'block', label: 'Block' }]] }) }),
		},
	}
	for (const kind of ['list/ForumPostList', 'grid/ForumPostGrid'])
		paths[`modules/forums/native/posts/${kind}Footer.tsx`] = { default: () => jsx('Footer', {}) }
	const ROW = 'modules/main_tabs_v2/native/tabs/messages/items/channel/MessagesItemChannelContent.tsx'
	const HEADER = 'modules/main_tabs_v2/native/channel/header/PrivateChannelButtons.tsx'
	const RIGHT = 'modules/chat_input/native/action_buttons/ChatInputRightActions.tsx'
	const dmRow = channelId => paths[ROW].default({ channel: { id: channelId } })
	const dmHeader = channelId => paths[HEADER].default.type({ channelId })
	const chatBar = () => paths[RIGHT].default.type({})
	const inner = element => element.type(element.props)
	const rolePill = { default: props => jsx('Pill', { role: props.role, onPress: () => log.requests.push({ method: 'role-menu' }) }) }
	const questMenu = { default: () => jsx('Sheet', { children: [jsx('RowGroup', { hasIcons: true, children: 'first' })] }) }
	const youBar = { type: () => jsx('Bars', { children: jsx('YouBar', {}) }) }
	const modules = {
		useKeyboardContextForType: { useKeyboardContextForType: () => ({ type: 'emoji' }) },
		KeyboardTypes: { KeyboardTypes: { EXPRESSION: 'expression' } },
		useSharedValue: { useSharedValue: value => ({ value }) },
		Svg: { Svg: 'Svg', Circle: 'Circle' },
		getUserAvatarURL: avatars,
		getUserAvatarSource: avatars,
		toggleSelfMute: { toggleSelfMute: () => (media.muted = !media.muted) },
		useYouBarTotalHeight: { useYouBarTotalHeight: () => 80 },
		transitionToGuild: { transitionToGuild: guildId => log.requests.push({ method: 'guild', guildId }) },
		pushModal: { pushModal: options => pushed.push(options), popModal: key => log.requests.push({ method: 'pop', key }) },
		selectVoiceChannel: {
			selectVoiceChannel: channelId => {
				voice = channelId
				log.requests.push({ method: 'voice', channelId })
			},
		},
		parse: { parse: text => text },
		canUserUse: { CLIENT_THEMES: 'themes', canUserUse: () => false },
		updateBackgroundGradientPreset: { updateBackgroundGradientPreset() {}, updateMobilePendingThemeIndex() {} },
		messageActions: {
			sendMessage: (channelId, message) => sent.push({ channelId, ...message }),
			editMessage: (channelId, messageId, message) => sent.push({ channelId, messageId, ...message }),
			receiveMessage() {},
		},
		HTTP: {
			HTTP: Object.fromEntries(
				['get', 'post', 'put', 'patch', 'del'].map(method => [
					method,
					async request => {
						log.requests.push({ method, ...request })
						const body = method === 'get' ? [{ id: '1', content: 'old', timestamp: '2026-01-01T10:00:00Z', author: { username: 'pal' }, attachments: [] }] : {}
						return { ok: true, status: 200, body }
					},
				]),
			),
		},
		sendBotMessage: { sendBotMessage: (_, content) => log.local.push(content) },
		getBestActiveInputForChannelId: { getBestActiveInputForChannelId: () => ({ insertText: text => log.inserted.push(text), handleSelectGIF: gif => log.inserted.push(gif), handleSelectSticker: sticker => log.inserted.push(sticker), setText: () => log.inserted.push('cleared') }) },
		getBuiltInCommands: { getBuiltInCommands: () => [] },
		type: { type: function QuestContextMenu() { return jsx('Menu', { items: [[{ key: 'first', label: 'first' }]] }) } },
		CustomStatusSetting: { CustomStatusSetting: { updateSetting: async value => log.requests.push({ method: 'status', value }) }, StatusSetting: {} },
		relativeTimeRounding: { relativeTimeRounding(rounding) { this.rounding = rounding }, relativeTimeThreshold() {} },
		maybeAutoUpgradeChannel: { maybeAutoUpgradeChannel: () => true },
		sendStickers: { sendStickers: () => 'sticker-sent' },
		updateGuildNotificationSettings: { updateGuildNotificationSettings: (id, value) => log.requests.push({ method: 'mute', id, ...value }) },
		createFriendInvite: {
			createFriendInvite: async () => ({ code: 'abc', expires_at: '2027-01-01T00:00:00Z', max_uses: 5, uses: 0 }),
			getAllFriendInvites: async () => {
				log.loaded.push('invites')
				return []
			},
			revokeFriendInvites: async () => {},
		},
	}
	const byProp = {
		sendMessage: modules.messageActions,
		HTTP: modules.HTTP,
	}
	const findModule = filter => {
		if (filter.name === 'LongPressMessageActionSheet') return sheet
		if (filter.name === 'QuestDockContextMenuActionSheet') return questMenu
		if (filter.name === 'QuestContextMenu') return {}
		if (filter.name === 'ThemedRolePill') return rolePill
		if (filter.name === 'RowManager') return rowManager
		if (filter.name === 'ChatInput') return chatInput
		if (filter.name === 'YouBarThemed') return youBar
		return byProp[filter.props[0]] ?? modules[filter.props[0]]
	}

	class rowManager {
		generate({ message }) {
			return {
				type: 1,
				changeType: 0,
				message: {
					id: message.id,
					channelId: message.channel_id,
					authorId: message.author.id,
					username: message.author.globalName,
					content: message.nodes ?? [{ type: 'text', content: message.content }],
				},
			}
		}
	}

	const repos = [
		{ url: 'valenced://internal', enabled: true, internal: true },
		{ url: 'https://old.example/index.json', enabled: false, internal: false },
	]

	const legacyThemes = { started: true, api: { jsonStorage: { cache: { themes: { 'https://old.example/theme.json': {} } } } } }
	const themeStorage = legacyThemes.api.jsonStorage
	themeStorage.get = async () => themeStorage.cache
	themeStorage.set = async value => Object.assign(themeStorage.cache.themes, value.themes)

	const valenced = {
		hidden: {
			plugins: {
				internal: {
					pList: new Map([['valenced.themes.legacy', legacyThemes]]),
					isPluginStarted: plugin => plugin.started,
				},
				repositories: {
					listRepos: async () => [...repos],
					setRepos: async config => {
						repos.splice(1, repos.length, ...config.map(repo => ({ ...repo, internal: false })))
						return null
					},
					refreshRepo: async url => log.requests.push({ method: 'refresh', url }),
				},
			},
		},
		react: {
			React: {
				useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
				useEffect: effect => {
					const undo = effect()
					if (typeof undo === 'function') effects.push(undo)
				},
				useRef: initial => ({ current: initial }),
				useReducer: () => [0, () => {}],
				useMemo: create => create(),
				useCallback: callback => callback,
				memo: component => component,
				Component: class {
					constructor(props) {
						this.props = props
					}
				},
				createElement: (type, props) => jsx(type, props),
				isValidElement: value => !!value && typeof value === 'object' && 'props' in value,
				Children: { toArray: children => [children].flat().filter(Boolean) },
				cloneElement: (element, props, ...children) => ({
					...element,
					props: { ...element.props, ...props, ...(children.length && { children: children.length > 1 ? children : children[0] }) },
				}),
			},
			ReactNative: {
				ScrollView: 'ScrollView',
				FlatList: 'FlatList',
				View: 'View',
				Image: 'Image',
				Pressable: 'Pressable',
				ActivityIndicator: 'ActivityIndicator',
				TextInput: 'TextInput',
				KeyboardAvoidingView: 'KeyboardAvoidingView',
				BackHandler: { addEventListener: () => ({ remove() {} }) },
				StyleSheet: { absoluteFill: {} },
				useWindowDimensions: () => ({ width: 400, height: 800 }),
				AppState: {
					addEventListener: (_, listener) => {
						appState.push(listener)
						return { remove() {} }
					},
				},
				Animated: {
					Value: class {
						constructor(value) {
							this.value = value
						}
						setValue(value) {
							this.value = value
						}
						stopAnimation(callback) {
							callback?.(this.value)
						}
						interpolate() {
							return this
						}
					},
					View: 'AnimatedView',
					spring: () => ({ start() {} }),
					timing: () => ({ start() {} }),
					parallel: () => ({ start() {} }),
					createAnimatedComponent: component => component,
				},
				PanResponder: { create: config => ({ panHandlers: config }) },
				Easing: { linear: value => value },
				Vibration: { vibrate: () => (vibrations += 1) },
				Linking: { openURL() {} },
				processColor: color => color,
				Keyboard: { metrics: () => undefined, isVisible: () => false, dismiss() {}, addListener: () => ({ remove() {} }) },
				Share: { share: value => log.shared.push(value) },
			},
			ReactJSXRuntime: { jsx, jsxs: jsx, Fragment: 'Fragment' },
			jsxRuntime: {
				afterJSX: (type, patch) => {
					hooks.set(type, patch)
					return () => hooks.delete(type)
				},
			},
		},
		components: { Page: { default: 'Page' } },
		externals: {
			ReactNativeClipboard: { Clipboard: { setString: text => log.copied.push(text) } },
			ReactNativeSafeAreaContext: { ReactNativeSafeAreaContext: { useSafeAreaInsets: () => ({ top: 24, bottom: 16 }) } },
		},
		discord: {
			design: { Design },
			utils: {
				modules: {
					finders: {
						getModuleWithImportedPath: (path, callback) => {
							assert.ok(paths[path], `no fake module for ${path}`)
							callback(paths[path])
							return () => {}
						},
						lookupModuleWithImportedPath: path => [paths[path]],
					},
				},
			},
			actions: {
				ToastActionCreators: { open: (_, options) => log.toasts.push(options.text) },
				ActionSheetActionCreators: { hideActionSheet() {}, openLazy: (sheet, key, props) => log.sheets.push({ sheet, key, props }) },
				AlertActionCreators: { openAlert: (key, element, onDismiss) => log.alerts.push({ key, onDismiss, ...element.props }), dismissAlert() {} },
			},
			common: {
				flux: { Dispatcher: { dispatch: payload => log.dispatched.push(payload) } },
				tokens: { Tokens: { default: { colors: {} } } },
			},
			flux: {
				Stores,
				getStore: (storeName, callback) => {
					callback(Stores[storeName])
					return () => {}
				},
				onFluxEventDispatched: (type, handler) => {
					;(handlers[type] ??= []).push(handler)
					return () => {}
				},
				onAnyFluxEventDispatched: handler => {
					anyHandlers.push(handler)
					return () => {}
				},
			},
		},
		modules: {
			finders: {
				filters: { withProps: (...props) => ({ props }), withName: filterName => ({ name: filterName }), createFilterGenerator: () => filterName => ({ name: filterName }) },
				getModules: (filter, callback) => {
					const found = findModule(filter)
					assert.ok(found, `no fake module for ${JSON.stringify(filter)}`)
					callback(found)
					return () => {}
				},
				lookupModule: filter => [findModule(filter)],
			},
		},
		patcher: { instead: patch('instead'), before: patch('before'), after: patch('after') },
		utils: {
			error: { getErrorStack: error => error?.stack ?? String(error) },
			discord: { lookupGeneratedIconComponent: icon => icon },
		},
		jsonStorage: {},
	}
	const makeStorage = initial => {
		const storage = {
			loaded: true,
			cache: structuredClone(initial ?? {}),
			use: () => storage.cache,
			set: async (value, replace) => {
				storage.cache = replace ? value : { ...storage.cache, ...value }
			},
		}
		return storage
	}
	valenced.jsonStorage.pluginStoragePathFor = (id, file) => `${id}/${file}`
	valenced.jsonStorage.getJsonStorage = (_, options) => makeStorage(options?.default)

	const respond = url => {
		if (url.startsWith('https://theme.example')) return { spec: 2, name: 'Example theme', semanticColors: {} }
		if (url.startsWith('https://repo.example')) return { format: 1, name: 'Example repo', plugins: {} }
		if (url.includes('sponsor.ajay.app'))
			return { titles: [{ title: 'A >iPhone review', original: false, votes: 3, locked: false }], thumbnails: [{ timestamp: 12, original: false, votes: 1, locked: false }] }
		return {}
	}

	const context = vm.createContext({
		valenced,
		plugin: options => options,
		console: { log() {}, warn: text => log.errors.push(text) },
		setTimeout: callback => timers.push(callback),
		clearTimeout() {},
		setInterval: callback => intervals.push(callback),
		clearInterval() {},
		btoa,
		fetch: async url => {
			log.fetches.push(url)
			return { ok: true, status: 200, json: async () => respond(url), arrayBuffer: async () => new ArrayBuffer(4) }
		},
	})

	const library = vm.runInContext(readFileSync('plugins/shared/build/js/index.js', 'utf8'), context).default
	const decorators = []
	library.start({ decorate: decorator => decorators.push(decorator) })
	const host = { api: {} }
	for (const decorator of decorators) decorator(host)

	const exports = vm.runInContext(readFileSync(`plugins/${name}/build/js/index.js`, 'utf8'), context)
	const definition = exports.default
	const jsonStorage = makeStorage(definition.jsonStorage?.default)
	const cleanups = []
	const themes = []
	const api = {
		cleanup: (...fns) => cleanups.push(...fns),
		plugin: { reportError: error => log.errors.push(String(error)), requireReload() {} },
		jsonStorage,
		shared: host.api.shared,
		themes: { registerGroup() {}, registerTheme: (_, __, theme) => themes.push(theme) },
	}
	definition.preInit?.(api)
	definition.start?.(api)

	const settle = async () => {
		for (let round = 0; round < 3; round++) {
			for (const timer of timers.splice(0)) timer()
			for (let i = 0; i < 50; i++) await Promise.resolve()
			await new Promise(resolve => setImmediate(resolve))
		}
	}

	const message = extra => {
		const record = { id: '400000000000000001', channel_id: CHANNEL, content: 'hello', author: users[FRIEND], flags: 0, attachments: [], embeds: [], mentions: [], state: 'SENT', ...extra }
		messages[record.id] = record
		return record
	}

	return {
		log,
		definition,
		api,
		jsonStorage,
		themes,
		settle,
		message,
		stores: Stores,
		modules,
		youBar,
		paths,
		hooks,
		dmRow,
		dmHeader,
		chatBar,
		inner,
		questMenu,
		rolePill,
		channel,
		channels,
		users,
		set: changes => {
			jsonStorage.cache = { ...jsonStorage.cache, ...changes }
		},
		emit: (type, payload) => [...(handlers[type] ?? []), ...anyHandlers].reduce((value, handler) => (value ? handler(value) : value), { type, ...payload }),
		avatars,
		media,
		row: record => new rowManager().generate({ message: record }),
		send: content => {
			modules.messageActions.sendMessage(CHANNEL, { content })
			return sent.at(-1).content
		},
		openSheet: record => {
			const tree = sheet.default({ message: record, channel })
			const groups = tree.props.children.props.children
			return groups.flatMap(group => [group.props.children].flat().map(row => row.props))
		},
		rows: record => {
			const tree = sheet.default({ message: record, channel })
			return tree.props.children.props.children.flatMap(group => [group.props.children].flat().filter(Boolean).map(row => row.props))
		},
		press: async (record, label) => {
			const tree = sheet.default({ message: record, channel })
			const rows = tree.props.children.props.children.flatMap(group => [group.props.children].flat().filter(Boolean).map(row => row.props))
			const found = rows.find(row => row.label === label)
			assert.ok(found, `no action "${label}" in ${rows.map(row => row.label)}`)
			await found.onPress()
			await settle()
		},
		run: async (command, value) => {
			const found = modules.getBuiltInCommands.getBuiltInCommands(1).find(entry => entry.name === command)
			assert.ok(found, `no command /${command}`)
			const args =
				value === undefined
					? []
					: typeof value === 'string'
						? [{ name: found.options[0]?.name, value }]
						: Object.entries(value).map(([name, entry]) => ({ name, value: entry }))
			await found.execute(args, { channel })
			await settle()
		},
		stop: () => {
			for (const cleanup of cleanups) cleanup()
		},
		ids: { ME, FRIEND, CHANNEL, GUILD },
		react: valenced.react,
		effects,
		pushed,
		boxed,
		chatInput,
		MessagesHandlers,
		repos,
		legacyThemes,
		joinVoice: channelId => (voice = channelId),
		voiceChannel: () => voice,
		clock: now => (vm.runInContext('Date', context).now = now),
	}
}

let vibrations = 0

function render(element) {
	if (Array.isArray(element)) return element.forEach(render)
	if (!element || typeof element !== 'object') return
	if (typeof element.type === 'function') return render(element.type(element.props))
	for (const value of Object.values(element.props ?? {})) if (typeof value === 'object') render(value)
}

const tests = {
	async 'popup-picker'(t) {
		const React = t.react.React
		const useState = React.useState
		const BUTTON = 'modules/chat_input/native/accessories/ChatInputExpressionButton.tsx'
		const elements = (node, out = []) => {
			if (Array.isArray(node)) node.forEach(child => elements(child, out))
			else if (node && typeof node === 'object' && 'props' in node && 'type' in node) {
				out.push(node)
				for (const value of Object.values(node.props)) if (value && typeof value === 'object') elements(value, out)
			}
			return out
		}
		const find = (tree, test) => elements(tree).find(test)
		const mount = element => {
			const slots = []
			return () => {
				let cursor = 0
				React.useState = initial => {
					const index = cursor++
					if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
					return [slots[index], value => (slots[index] = typeof value === 'function' ? value(slots[index]) : value)]
				}
				try {
					return element.type(element.props)
				} finally {
					React.useState = useState
				}
			}
		}
		const press = (tree, label) => find(tree, node => node.props.accessibilityLabel === label).props.onPress()
		const cells = (grid, kind) => {
			const list = find(grid, node => node.type === 'FlatList')
			const row = list.props.data.find(row => row.kind === kind)
			return elements(list.props.renderItem({ item: row })).filter(node => node.props.item).map(node => t.inner(node))
		}

		const all = grid => {
			const list = find(grid, node => node.type === 'FlatList')
			return list.props.data
				.filter(row => row.kind !== 'head')
				.flatMap(row => elements(list.props.renderItem({ item: row })).filter(node => node.props.item).map(node => t.inner(node)))
		}
		const label = (grid, name) => all(grid).find(cell => cell.props.accessibilityLabel === name)

		const emoji = (name, extra) => ({ id: name, name, guildId: t.ids.GUILD, ...extra })
		t.stores.SelectedChannelStore.getChannelId = () => t.ids.CHANNEL
		t.stores.EmojiStore = {
			getDisambiguatedEmojiContext: () => ({
				getTopEmojiWithoutFetchingLatest: () => [emoji('husk')],
				getNewlyAddedEmojiForGuild: () => [emoji('fresh')],
				getFrequentlyUsedEmojisWithoutFetchingLatest: () => [],
				favoriteEmojisWithoutFetchingLatest: [],
				getGroupedCustomEmoji: () => new Map([[t.ids.GUILD, [emoji('locked'), emoji('hidden')]]]),
			}),
			getHiddenEmojiIds: () => new Set(['hidden']),
			searchWithoutFetchingLatest: () => ({ unlocked: [emoji('found')], locked: [] }),
		}
		t.stores.SortedGuildStore = { getFlattenedGuildIds: () => [t.ids.GUILD] }
		t.stores.StickersStore = {
			addChangeListener() {},
			removeChangeListener() {},
			getAllGuildStickers: () => new Map([[t.ids.GUILD, [{ id: '1', name: 'wave', format_type: 1, guild_id: t.ids.GUILD }]]]),
			getStickerById: () => undefined,
		}
		t.stores.UserSettingsProtoStore = { frecencyWithoutFetchingLatest: { favoriteGifs: { gifs: { 'https://tenor.com/a': { src: 'https://media.tenor.com/xAAAPo/a.mp4', width: 1, height: 1, order: 1 } } } } }
		t.modules.HTTP.HTTP.get = async request => ({
			ok: true,
			status: 200,
			body:
				request.url === '/gifs/trending'
					? { categories: [{ name: 'cats', src: 'b.webp' }], gifs: [{ src: 'a.webp' }] }
					: [{ id: '7', url: 'https://tenor.com/c', src: 'c.webp', gif_src: 'c.gif', width: 1, height: 1 }],
		})

		let keyboard = 0
		const button = t.paths[BUTTON].default
		const create = props => t.hooks.get(button)({ type: button, props })
		button.type(create({ active: true, onPress: () => keyboard++ }).props).props.onPress()
		assert.equal(keyboard, 1)

		const element = create({ active: false, onPress: () => keyboard++ })
		const smiley = button.type(element.props)
		smiley.props.ref({ measureInWindow: callback => callback(0, 700, 40, 40) })
		element.props.onPress()
		assert.equal(keyboard, 1)
		element.props.onPress()
		smiley.props.onPress()
		assert.equal(keyboard, 1)

		const layer = t.paths['modules/toast/native/AppToastContainer.tsx'].default({}).props.children[1]
		const popup = mount(t.inner(layer).props.children)
		let tree = popup()
		tree.props.ref.current = { measureInWindow: callback => callback(0, 0, 400, 800) }
		tree.props.onLayout()
		tree = popup()
		const panel = find(tree, node => node.type === 'AnimatedView')
		assert.equal(panel.props.style[1].bottom, 108)
		assert.equal(panel.props.style[1].height, 460)
		assert.equal(panel.props.style[1].width, 384)

		const content = () => mount(find(popup(), node => node.props.channel && node.props.size))
		let grid = mount(content()())()
		assert.equal(cells(grid, 'row')[0].props.accessibilityLabel, ':husk:')
		assert.equal(cells(grid, 'new').length, 1)
		assert.equal(label(grid, ':hidden:'), undefined)
		assert.equal(label(grid, ':locked:').props.accessibilityState.disabled, true)
		label(grid, ':locked:').props.onPress()
		assert.equal(t.log.toasts.at(-1), "You can't use this here")
		cells(grid, 'row')[0].props.onPress()
		assert.deepEqual(t.log.inserted, [':husk:'])

		smiley.props.onPress()
		grid = mount(content()())()
		label(grid, ':smile:').props.onPress()
		assert.deepEqual(t.log.inserted, [':husk:', '😄'])

		smiley.props.onPress()
		tree = popup()
		press(tree, 'Stickers')
		grid = mount(content()())()
		cells(grid, 'row')[0].props.onPress()
		assert.deepEqual(t.log.inserted.slice(2), [{ id: '1', name: 'wave', format_type: 1, guild_id: t.ids.GUILD }, 'cleared'])

		await t.settle()
		smiley.props.onPress()
		tree = popup()
		press(tree, 'GIFs')
		const gifTab = () => mount(find(popup(), node => node.props.setQuery))
		const cards = view => {
			const list = find(view, node => node.type === 'FlatList')
			return list.props.data.flatMap(row => list.props.renderItem({ item: row }).props.children.map(node => t.inner(node)))
		}
		const card = (view, name) => cards(view).find(node => node.props.accessibilityLabel === name)
		let gifView = gifTab()
		assert.ok(card(gifView(), 'cats'))
		card(gifView(), 'Favorites').props.onPress()
		const still = card(gifView(), 'GIF')
		assert.equal(find(still, node => node.type === 'Image').props.source.uri, 'https://media.tenor.com/xAAAAM/a.gif')
		still.props.onPress()
		assert.equal(t.log.inserted.at(-1).url, 'https://tenor.com/a')

		smiley.props.onPress()
		tree = popup()
		press(tree, 'GIFs')
		gifView = gifTab()
		card(gifView(), 'Trending GIFs').props.onPress()
		await t.settle()
		const trending = card(gifView(), 'GIF')
		assert.equal(find(trending, node => node.type === 'Image').props.source.uri, 'c.webp')
		trending.props.onPress()
		assert.equal(t.log.inserted.at(-1).gifSrc, 'c.gif')

		smiley.props.onPress()
		tree = popup()
		press(tree, 'Close picker')
		assert.equal(t.inner(layer), null)
	},

	async 'channel-guard'(t) {
		assert.equal(t.send('free'), 'free')
		await t.press(t.message(), 'Guard This Channel')
		const button = (alert, index) => alert.actions.props.children[index].props.onPress()
		t.modules.messageActions.sendMessage(t.ids.CHANNEL, { content: 'careful' })
		assert.equal(t.log.sent.length, 1)
		assert.equal(t.log.alerts[0].title, 'Send to #general?')
		button(t.log.alerts[0], 0)
		assert.equal(t.log.sent.at(-1).content, 'careful')
		t.modules.messageActions.sendMessage(t.ids.CHANNEL, { content: 'oops' })
		button(t.log.alerts[1], 1)
		t.log.alerts[1].onDismiss()
		await t.settle()
		assert.deepEqual([...t.log.inserted], ['oops'])
		t.modules.messageActions.sendMessage(t.ids.CHANNEL, { content: 'tapped away' })
		t.log.alerts[2].onDismiss()
		await t.settle()
		assert.deepEqual([...t.log.inserted], ['oops', 'tapped away'])
		assert.equal(t.log.sent.length, 2)
	},
	async 'left-on-read'(t) {
		const ids = ['500000000000000001', '500000000000000002']
		for (const id of ids) t.channels[id] = { id, type: 1, recipients: [t.ids.FRIEND] }
		t.stores.PrivateChannelSortStore = { getPrivateChannelIds: () => ids }
		t.stores.RelationshipStore.isBlocked = () => false
		t.modules.HTTP.HTTP.get = async request => {
			const author = request.url.includes(ids[0]) ? t.ids.FRIEND : t.ids.ME
			return { body: [{ type: 0, content: 'you there?', timestamp: new Date(Date.now() - 7200000).toISOString(), author: { id: author } }] }
		}
		await t.settle()
		assert.deepEqual(Object.keys(t.jsonStorage.cache.waiting), [ids[0]])
		const mark = t.dmRow(ids[0]).props.children[0].props.children[1]
		assert.equal(t.inner(mark).props.children, 'Unanswered')
		assert.equal(t.inner(t.dmRow(ids[1]).props.children[0].props.children[1]), null)
		t.emit('MESSAGE_CREATE', { message: { channel_id: ids[0], author: { id: t.ids.ME } } })
		assert.deepEqual(Object.keys(t.jsonStorage.cache.waiting), [])
		render(t.definition.SettingsComponent({ api: t.api }))
	},
	async 'pick-someone'(t) {
		t.modules.HTTP.HTTP.get = async () => ({ body: [{ author: { id: t.ids.FRIEND } }, { author: { id: '9', bot: true } }] })
		await t.run('pick')
		assert.equal(t.log.sent.at(-1).content, '🎲 I pick **Pal**')
		await t.run('pick', 'buys snacks @everyone')
		assert.equal(t.log.sent.at(-1).content, '🎲 **Pal** — buys snacks @\u200beveryone')
	},
	async 'chat-stats'(t) {
		const mine = { id: '1', author: { id: t.ids.ME } }
		t.jsonStorage.loaded = false
		t.emit('MESSAGE_CREATE', { message: mine })
		assert.equal(t.jsonStorage.cache.total ?? 0, 0)
		t.jsonStorage.loaded = true
		t.emit('MESSAGE_CREATE', { optimistic: true, message: mine })
		t.emit('MESSAGE_CREATE', { message: mine })
		t.emit('MESSAGE_CREATE', { message: mine })
		t.emit('MESSAGE_CREATE', { message: { id: '2', author: { id: t.ids.FRIEND } } })
		assert.equal(t.jsonStorage.cache.total, 1)
		await t.run('mystats')
		assert.match(t.log.alerts[0].extraContent.props.children.props.children, /Today: 1\n/)
	},
	async 'role-members'(t) {
		t.stores.GuildMemberStore = { getMember: () => ({ roles: ['9'] }), getMembers: () => [{ userId: t.ids.FRIEND, roles: ['9'] }] }
		t.stores.GuildRoleStore = { getRole: () => ({ id: '9', name: 'Mods' }), getSortedRoles: () => [{ id: '9', name: 'Mods' }] }
		t.modules.HTTP.HTTP.get = async () => { throw new Error('Missing Permissions') }
		const pill = t.rolePill.default({ role: { id: '9', name: 'Mods' }, guildId: t.ids.GUILD })
		pill.props.onPress()
		await t.settle()
		assert.equal(t.log.alerts[0].title, 'Mods (loaded only: 1)')
		t.log.alerts[0].extraContent.props.children.props.children[0].props.onPress()
		await t.settle()
		assert.equal(t.log.profiles[0].userId, t.ids.FRIEND)
		pill.props.onLongPress()
		assert.equal(t.log.requests.at(-1).method, 'role-menu')
		await t.press(t.message(), 'Role Members')
		assert.equal(t.log.alerts[1].title, 'Whose role?')
	},
	async 'quest-duration'(t) {
		const quest = { config: { messages: { questName: 'Watch it' }, taskConfigV2: { tasks: { WATCH_VIDEO_ON_MOBILE: { target: 185 } } } } }
		t.stores.QuestsStore = { quests: new Map([['1', quest]]) }
		const tree = t.questMenu.default({ quest })
		assert.equal(tree.props.children.props.children[1].props.label, 'Video length: 3:05')
		const menu = t.modules.type.type({ quest })
		assert.equal(menu.props.items[0].at(-1).label, 'Video length: 3:05')
		assert.equal(t.modules.type.type({}).props.items[0].length, 1)
	},
	async 'emoji-pins'(t) {
		const guild = id => ({ type: 'GUILD', guild: { id } })
		const categories = [{ type: 'RECENT' }, guild('a'), guild('b'), guild('c'), { type: 'UNICODE' }]
		const picker = t.paths['modules/emoji_picker/EmojiPickerUtils.tsx']
		t.stop()
		picker.useEmojiCategories = () => categories
		t.definition.start({ ...t.api, cleanup() {} })
		t.set({ pinned: ['c', 'b'] })
		assert.deepEqual([...picker.useEmojiCategories().map(c => c.guild?.id ?? c.type)], ['RECENT', 'c', 'b', 'a', 'UNICODE'])
		const menu = () => t.paths['modules/guilds_bar/native/utils/getGuildsBarGuildMenuItems.tsx'].default('a')
		assert.equal(menu().at(-1).label, 'Pin in Emoji Picker')
		menu().at(-1).action()
		assert.deepEqual([...t.jsonStorage.cache.pinned], ['c', 'b', 'a'])
		assert.equal(menu().at(-1).label, 'Unpin from Emoji Picker')
		assert.equal(menu().length, 2)
		assert.equal(picker.useEmojiCategories(), picker.useEmojiCategories())
	},
	async 'catch-up'(t) {
		const base = BigInt(Date.now() - 1420070400000) << 22n
		const at = n => String(base + BigInt(n))
		const DM = '200000000000000002'
		const MUTED = '200000000000000003'
		const BOT = '200000000000000004'
		const OLD = '200000000000000005'
		const unread = new Set([DM, MUTED, BOT, OLD])
		const mentions = { [t.ids.CHANNEL]: 2 }
		t.channels[DM] = { id: DM, type: 1, recipients: [t.ids.FRIEND] }
		t.channels[MUTED] = { id: MUTED, type: 3, recipients: [t.ids.FRIEND] }
		t.channels[BOT] = { id: BOT, type: 1, recipients: ['100000000000000009'] }
		t.channels[OLD] = { id: OLD, type: 1, recipients: [t.ids.FRIEND] }
		t.users['100000000000000009'] = { id: '100000000000000009', username: 'counter', discriminator: '0', bot: true }
		t.stores.PrivateChannelSortStore = { getPrivateChannelIds: () => [MUTED, DM, BOT, OLD] }
		t.stores.UserGuildSettingsStore.isChannelMuted = (_, id) => id === MUTED
		t.stores.ReadStateStore = {
			hasUnread: id => unread.has(id),
			getMentionCount: id => mentions[id] ?? 0,
			getMentionChannelIds: () => Object.keys(mentions),
			ackMessageId: id => (id === DM ? at(500) : at(700)),
			lastMessageId: id => (id === OLD ? '503' : id === DM ? at(503) : at(705)),
		}
		const message = (id, content) => ({ id, content, author: { id: t.ids.FRIEND }, attachments: [] })
		let offline = false
		t.modules.HTTP.HTTP.get = async request => {
			t.log.requests.push({ method: 'get', ...request })
			if (offline) throw new Error('offline')
			if (request.url === '/users/@me/mentions') return { body: [{ id: at(702), channel_id: t.ids.CHANNEL }] }
			if (request.url === `/channels/${DM}/messages`) return { body: [at(503), at(499), at(501), at(502)].map(id => message(id, `dm ${id}`)) }
			return { body: [message(at(702), `hey <@${t.ids.ME}>`), message(at(701), 'earlier')] }
		}
		const replies = []
		t.modules.messageActions.sendMessage = (channelId, body, _, options) => replies.push({ channelId, content: body.content, options })

		const overlay = t.youBar.type({}).props.children[1]
		const button = () => t.inner(overlay).props.children.props.children[0]
		assert.equal(button().props.accessibilityLabel, 'Catch Up, 2 unread')
		assert.equal(t.inner(overlay).props.style.alignItems, 'center')
		t.set({ pings: false })
		assert.equal(button().props.accessibilityLabel, 'Catch Up, 1 unread')
		t.set({ pings: true })
		button().props.onPress()

		const [opened] = t.log.sheets
		assert.equal(opened.key, 'catch-up')
		const { default: Stack } = await opened.sheet
		const { session } = opened.props
		assert.deepEqual(Array.from(session.chats, chat => chat.channelId), [DM, t.ids.CHANNEL])
		const view = () => Stack({ session })
		const find = (node, match) => {
			if (Array.isArray(node)) return node.map(child => find(child, match)).find(Boolean)
			if (!node || typeof node !== 'object') return
			return match(node) ? node : find(node.props?.children, match)
		}
		const press = text => find(view(), node => node.props.text === text).props.onPress()
		const card = () => t.inner(find(view(), node => typeof node.type === 'function' && node.props.chat))

		press('Mark read')
		await t.settle()
		assert.equal(session.at, 0)
		assert.deepEqual(Array.from(session.loaded.get(DM).messages, item => item.id), [at(501), at(502), at(503)])
		assert.equal(session.loaded.get(t.ids.CHANNEL).ping, at(702))
		render(view())

		press('Mark read')
		await t.settle()
		assert.equal(session.at, 1)
		assert.equal(t.log.dispatched.length, 0)
		press('Undo')
		assert.equal(session.at, 0)
		assert.equal(session.read, 0)

		card().props.onPanResponderRelease(null, { dx: 120, dy: 0 })
		await t.settle()
		assert.equal(session.at, 1)
		render(view())
		find(view(), node => node.type === 'TextInput').props.onChange('  on my way ')
		const deliver = t.modules.messageActions.sendMessage
		t.modules.messageActions.sendMessage = async channelId => t.emit('MESSAGE_SEND_FAILED', { channelId })
		press('Send')
		await t.settle()
		assert.equal(session.at, 1)
		assert.equal(t.log.toasts.at(-1), 'Could not send your reply')
		t.modules.messageActions.sendMessage = deliver
		press('Send')
		await t.settle()
		assert.equal(replies[0].content, 'on my way')
		assert.equal(replies[0].options.messageReference.message_id, at(702))
		assert.deepEqual(
			Array.from(t.log.dispatched, event => `${event.type} ${event.channels[0].channelId} ${event.channels[0].messageId}`),
			[`BULK_ACK ${DM} ${at(503)}`, `BULK_ACK ${t.ids.CHANNEL} ${at(705)}`],
		)
		assert.ok(find(view(), node => node.props.children === 'All caught up'))
		assert.ok(find(view(), node => node.props.children === '1 marked read · 1 replied'))

		offline = true
		button().props.onPress()
		const again = t.log.sheets[1].props.session
		const retry = () => t.inner(find(Stack({ session: again }), node => typeof node.type === 'function' && node.props.chat))
		Stack({ session: again })
		await t.settle()
		assert.equal(again.loaded.get(DM), 'failed')
		offline = false
		find(retry(), node => node.props.text === 'Try again').props.onPress()
		await t.settle()
		assert.equal(again.loaded.get(DM).messages.length, 3)
		retry().props.onPanResponderRelease(null, { dx: -120, dy: 0 })
		await t.settle()
		assert.equal(again.kept, 1)
		assert.equal(t.log.dispatched.length, 2)

		unread.clear()
		delete mentions[t.ids.CHANNEL]
		assert.equal(t.inner(overlay), null)
		find(t.definition.SettingsComponent({ api: t.api }), () => false)
	},
	async 'chat-shortcuts'(t) {
		await t.press(t.message(), 'Add Chat Shortcut')
		const menu = () => t.paths['modules/guilds_bar/native/utils/getGuildsBarGuildMenuItems.tsx'].default(t.ids.GUILD)
		assert.equal(menu().at(-1).label, 'Add Server Shortcut')
		menu().at(-1).action()
		assert.equal(menu().at(-1).label, 'Remove Server Shortcut')
		assert.deepEqual([...t.jsonStorage.cache.shortcuts], [t.ids.CHANNEL, `guild:${t.ids.GUILD}`])
		const overlay = t.youBar.type({}).props.children[1]
		const column = t.inner(overlay)
		assert.equal(column.props.style.bottom, 88)
		const [server, chat] = column.props.children[0].props.children.props.children
		t.inner(server).props.onPress()
		assert.equal(t.log.requests.at(-1).guildId, t.ids.GUILD)
		assert.equal(t.inner(chat).props.accessibilityLabel, '#general')
		assert.equal(t.inner(chat).props.children[0].props.style[0].width, 52)
		t.set({ size: 'small' })
		const small = t.inner(overlay).props.children[0].props.children.props.children
		assert.equal(t.inner(small[1]).props.children[0].props.style[0].width, 40)
		t.jsonStorage.cache.shortcuts.push('gone')
		assert.equal(t.inner(overlay).props.children[0].props.children.props.children.length, 2)
		t.jsonStorage.cache.shortcuts.pop()
		render(overlay)
		render(t.definition.SettingsComponent({ api: t.api }))
		const held = () => {
			const outer = t.paths['modules/channel/native/ChannelLongPressActionSheet.tsx'].default({ channel: t.channel })
			return t.inner(outer).props.children.at(-1).props.children[0].props
		}
		assert.equal(held().label, 'Remove Chat Shortcut')
		t.stores.ReadStateStore = { getMentionCount: () => 3, hasUnread: () => true }
		assert.equal(t.inner(chat).props.accessibilityLabel, '#general, 3 unread mentions')
		assert.equal(t.inner(t.inner(chat).props.children[1]).props.children.props.children, 3)
		t.inner(chat).props.onLongPress()
		const buttons = t.log.alerts.at(-1).actions.props.children
		assert.equal(buttons.map(button => button.props.text).join(), 'Move up,Remove,Cancel')
		buttons[0].props.onPress()
		assert.equal(t.jsonStorage.cache.shortcuts.join(), `guild:${t.ids.GUILD},${t.ids.CHANNEL}`)
		t.set({ side: 'left' })
		assert.equal(t.inner(overlay).props.style.left, 12)
		menu().at(-1).action()
		await t.press(t.message(), 'Remove Chat Shortcut')
		assert.equal(t.jsonStorage.cache.shortcuts.length, 0)
		assert.equal(t.inner(overlay), null)
	},
	async 'hide-avatars'(t) {
		const friend = { id: t.ids.FRIEND }
		const menu = () => t.paths['modules/user_profile/native/UserProfileOverflowMenu.tsx'].default({ user: friend })
		const item = () => menu().props.children.props.items[0].at(-1)
		assert.equal(t.avatars.getUserAvatarURL(friend), `https://cdn.discordapp.com/avatars/${t.ids.FRIEND}/face.png`)
		assert.equal(item().label, 'Hide Profile Picture')
		item().action()
		assert.match(t.avatars.getUserAvatarURL(friend), /embed\/avatars\/\d\.png$/)
		assert.match(t.avatars.getUserAvatarSource(friend).uri, /embed\/avatars/)
		assert.equal(t.avatars.getUserAvatarURL({ id: t.ids.ME }), `https://cdn.discordapp.com/avatars/${t.ids.ME}/face.png`)
		const event = t.emit('MESSAGE_CREATE', { message: { embeds: [{ author: { icon_url: `https://cdn.discordapp.com/avatars/${t.ids.FRIEND}/face.png` } }] } })
		assert.match(event.message.embeds[0].author.icon_url, /embed\/avatars/)
		render(t.definition.SettingsComponent({ api: t.api }))
		assert.equal(item().label, 'Show Profile Picture')
		item().action()
		assert.equal(t.avatars.getUserAvatarURL(friend), `https://cdn.discordapp.com/avatars/${t.ids.FRIEND}/face.png`)
	},
	async 'media-lock'(t) {
		assert.equal(t.media.muted, true)
		assert.equal(t.log.dispatched.at(-1).enabled, false)
		assert.ok(t.emit('AUDIO_TOGGLE_SELF_MUTE', {}))
		assert.ok(t.emit('MEDIA_ENGINE_SET_VIDEO_ENABLED', { enabled: true }))
		t.media.muted = false
		t.emit('RTC_CONNECTION_STATE', { state: 'RTC_CONNECTED' })
		await t.settle()
		assert.equal(t.media.muted, true)
		t.media.muted = false
		t.emit('VOICE_CHANNEL_SELECT', { channelId: t.ids.CHANNEL })
		await t.settle()
		assert.equal(t.media.muted, true)
		t.media.muted = false
		t.emit('VOICE_CHANNEL_SELECT', { channelId: t.ids.CHANNEL })
		await t.settle()
		assert.equal(t.media.muted, false)
		t.emit('RTC_CONNECTION_STATE', { state: 'RTC_CONNECTED' })
		await t.settle()
		assert.equal(t.media.muted, true)
		t.media.muted = false
		t.emit('RTC_CONNECTION_STATE', { state: 'RTC_CONNECTED' })
		await t.settle()
		assert.equal(t.media.muted, false)
	},
	async 'ping-drop'(t) {
		const host = () => t.paths['modules/toast/native/AppToastContainer.tsx'].default({})
		const layer = () => host().props.children[1]
		const bubbles = () => t.inner(layer())?.props.children ?? []
		const ping = (id, extra = {}) => ({ message: { id, type: 0, channel_id: t.ids.CHANNEL, author: { id: t.ids.FRIEND }, content: 'hey', mentions: [{ id: t.ids.ME }], mention_roles: [], mention_everyone: false, ...extra } })
		t.emit('MESSAGE_CREATE', ping('m1'))
		t.emit('MESSAGE_CREATE', ping('m2'))
		assert.equal(bubbles().length, 1)
		assert.equal(bubbles()[0].props.ping.count, 2)
		t.emit('MESSAGE_CREATE', ping('m3', { mentions: [] }))
		t.emit('MESSAGE_CREATE', ping('m4', { author: { id: t.ids.ME } }))
		assert.equal(bubbles()[0].props.ping.count, 2)
		render(layer())
		t.inner(bubbles()[0]).props.onPanResponderRelease(null, { dy: -100, vy: -1 })
		assert.equal(bubbles()[0].props.ping.leaving, true)
		await t.settle()
		assert.equal(bubbles().length, 0)
		t.emit('MESSAGE_CREATE', ping('m5'))
		t.emit('MESSAGE_DELETE', { id: 'm5' })
		assert.equal(bubbles()[0].props.ping.leaving, true)
		await t.settle()
		t.emit('MESSAGE_CREATE', ping('m6'))
		t.emit('CHANNEL_SELECT', { channelId: t.ids.CHANNEL })
		await t.settle()
		assert.equal(bubbles().length, 0)
		t.set({ friendsOnly: true, vibrate: true, layout: 'stack', showPlace: true })
		t.emit('MESSAGE_CREATE', ping('m7', { author: { id: 'stranger' } }))
		assert.equal(bubbles().length, 0)
		t.emit('MESSAGE_CREATE', ping('m8'))
		t.emit('MESSAGE_CREATE', ping('m9', { author: { id: 'pal' } }))
		assert.equal(vibrations, 2)
		const [first, second] = bubbles()
		assert.equal(first.props.overlap, false)
		assert.equal(first.props.label, undefined)
		assert.equal(second.props.overlap, true)
		assert.equal(second.props.label, '#general')
		render(layer())
	},
	async 'quote-jar'(t) {
		await t.press(t.message({ content: 'ship it @everyone' }), 'Add to Quote Jar')
		await t.run('jar')
		assert.equal(t.log.sent.at(-1).content, '> ship it @\u200beveryone\n— Pal')
		await t.press(t.message(), 'Remove from Quote Jar')
		assert.equal(t.jsonStorage.cache.quotes.length, 0)
		await t.run('jar')
		assert.equal(t.log.toasts.at(-1), 'Your quote jar is empty')
	},
	async 'clean-forward'(t) {
		t.channels.dm = { id: 'dm', type: 1, recipients: [t.ids.FRIEND] }
		t.stores.PrivateChannelSortStore = { getPrivateChannelIds: () => ['dm'] }
		t.emit('CHANNEL_SELECT', { channelId: t.ids.CHANNEL })
		await t.press(t.message({ content: 'look', attachments: [{ url: 'https://cdn.discordapp.com/a.png' }] }), 'Clean Forward')
		const rows = t.log.alerts[0].extraContent.props.children.props.children
		assert.equal(rows.length, 2)
		rows[1].props.onPress()
		await t.settle()
		assert.equal(t.log.sent.at(-1).channelId, 'dm')
		assert.equal(t.log.sent.at(-1).content, 'look\nhttps://cdn.discordapp.com/a.png')
	},
	async 'reply-chain'(t) {
		const first = t.message({ id: '400000000000000001', content: 'one' })
		const second = t.message({ id: '400000000000000002', content: 'two', messageReference: { message_id: first.id, channel_id: t.ids.CHANNEL } })
		const third = t.message({ id: '400000000000000003', content: 'three', messageReference: { message_id: second.id, channel_id: t.ids.CHANNEL } })
		t.stores.MessageStore.getMessages = () => ({ toArray: () => [first, second, third] })
		await t.press(second, 'Show Reply Chain')
		const text = t.log.alerts[0].extraContent.props.children.props.children
		assert.equal(text, 'Pal: one\n\n▶ Pal: two\n\nPal: three')
	},
	async 'multi-copy'(t) {
		const first = t.message({ id: '400000000000000001', content: 'earlier one' })
		const second = t.message({ id: '400000000000000002', content: `hi <@${t.ids.ME}> <:wave:1>` })
		const third = t.message({ id: '400000000000000003', content: '', attachments: [{ filename: 'map.png' }] })
		const handlers = new t.MessagesHandlers()
		const tap = record => {
			handlers.params
			handlers.handleTapMessage({ nativeEvent: { messageId: record.id } })
		}
		const host = t.paths['modules/toast/native/AppToastContainer.tsx'].default({})
		const layer = host.props.children[1]
		const buttons = () => {
			const bar = t.inner(layer)
			if (!bar) return
			const [close, forward, copy] = bar.props.children
			return { close, forward, copy: copy.props.children }
		}
		const tinted = record => !!t.row(record).backgroundHighlight

		assert.equal(buttons(), undefined)
		tap(first)
		assert.equal(tinted(first), false)

		await t.press(second, 'Multi Copy')
		assert.equal(tinted(second), true)
		tap(third)
		tap(first)
		tap(first)
		assert.equal(tinted(third), true)
		assert.equal(tinted(first), false)
		buttons().copy.props.onPress()
		assert.equal(t.log.copied.at(-1), 'Pal: hi @Me :wave:\nPal: [map.png]')
		assert.equal(buttons(), undefined)
		assert.equal(tinted(second), false)

		t.set({ names: false })
		await t.press(second, 'Multi Copy')
		tap(second)
		buttons().copy.props.onPress()
		assert.equal(t.log.toasts.at(-1), 'Tap a message first')
		t.emit('CHANNEL_SELECT', { channelId: 'elsewhere' })
		assert.equal(buttons(), undefined)

		await t.press(second, 'Multi Copy')
		buttons().close.props.onPress()
		assert.equal(buttons(), undefined)

		const forwarded = []
		t.modules.sendForward = { sendForward: async (message, channelId) => forwarded.push([message.id, channelId]), sendForwards() {} }
		t.stores.PrivateChannelSortStore = { getPrivateChannelIds: () => ['dm'] }
		t.channels.dm = { id: 'dm', type: 1, recipients: [t.ids.FRIEND] }
		await t.press(third, 'Multi Copy')
		tap(second)
		buttons().forward.props.onPress()
		assert.ok(buttons())
		const places = t.log.alerts.at(-1).extraContent.props.children.props.children
		places.at(-1).props.onPress()
		await t.settle()
		assert.equal(forwarded.map(entry => entry.join()).join(' '), `${second.id},dm ${third.id},dm`)
		assert.match(t.log.toasts.at(-1), /^Forwarded 2 messages/)
		assert.equal(buttons(), undefined)

		t.modules.sendForward.sendForward = async message => {
			if (message.id === third.id) throw { status: 403 }
		}
		await t.press(third, 'Multi Copy')
		tap(second)
		buttons().forward.props.onPress()
		t.log.alerts.at(-1).extraContent.props.children.props.children[0].props.onPress()
		await t.settle()
		assert.equal(t.log.toasts.at(-1), 'Forwarded 1, 1 could not be sent')
		render(t.definition.SettingsComponent({ api: t.api }))
	},
	async 'who-is-this'(t) {
		const user = { ...t.users[t.ids.FRIEND], username: 'oldpal', globalName: 'Old Pal' }
		t.users[t.ids.FRIEND] = user
		let nick = 'Captain'
		t.stores.GuildMemberStore = { getNick: () => nick }
		const menu = () => t.paths['modules/user_profile/native/UserProfileOverflowMenu.tsx'].default({ user: { id: t.ids.FRIEND } })
		const open = () => {
			menu().props.children.props.items[0].at(-1).action()
			return t.log.alerts.at(-1).extraContent.props.children.props.children
		}

		assert.match(open(), /No other names/)
		t.emit('MESSAGE_CREATE', { guildId: t.ids.GUILD, message: { author: user, member: { nick } } })
		nick = 'Admiral'
		const renamed = { id: t.ids.FRIEND, username: 'pal', global_name: 'Pal' }
		t.users[t.ids.FRIEND] = { ...user, username: 'pal', globalName: 'Pal' }
		t.emit('GUILD_MEMBER_UPDATE', { guildId: t.ids.GUILD, user: renamed, nick })
		await t.settle()

		const text = open()
		assert.match(text, /Old Pal\ndisplay name · last seen/)
		assert.match(text, /oldpal\nusername/)
		assert.match(text, /Captain\nnickname in Server · last seen/)
		assert.match(text, /Admiral\nnickname in Server · current/)
		assert.doesNotMatch(text, /(^|\n)Pal\n/)
		assert.equal(t.jsonStorage.cache.people[t.ids.FRIEND].length, 6)

		const clear = () => {
			const page = t.definition.SettingsComponent({ api: t.api })
			const extra = page.props.children.props.children.props.children[1]
			extra.type(extra.props).props.children.props.onPress()
		}
		clear()
		assert.equal(Object.keys(t.jsonStorage.cache.people).length, 0)
		t.emit('MESSAGE_CREATE', { message: { author: user } })
		t.stop()
		await t.settle()
		assert.ok(t.jsonStorage.cache.people[t.ids.FRIEND])
		clear()
		assert.equal(Object.keys(t.jsonStorage.cache.people).length, 0)
		assert.equal(t.log.toasts.at(-1), 'Saved names cleared')
	},
	async 'your-turn'(t) {
		const left = [30000, 0]
		t.stores.SlowmodeStore = { getSlowmodeCooldownGuess: () => left.shift() ?? 0 }
		t.channel.rateLimitPerUser = 5
		t.emit('MESSAGE_CREATE', { message: { channel_id: t.ids.CHANNEL, author: { id: t.ids.ME } } })
		await t.settle()
		assert.equal(left.length, 2)
		t.channel.rateLimitPerUser = 30
		t.emit('MESSAGE_CREATE', { message: { channel_id: t.ids.CHANNEL, author: { id: t.ids.FRIEND } } })
		await t.settle()
		assert.equal(left.length, 2)
		t.emit('MESSAGE_CREATE', { message: { channel_id: t.ids.CHANNEL, author: { id: t.ids.ME } } })
		await t.settle()
		assert.deepEqual([...t.log.toasts], ['Your turn in #general'])
	},
	async 'there-you-are'(t) {
		t.stores.MessageStore.getMessages = () => ({ toArray: () => [] })
		const record = () => t.message()
		const menu = () => t.paths['modules/user_profile/native/UserProfileOverflowMenu.tsx'].default({ user: { id: t.ids.FRIEND } })
		const item = () => menu().props.children.props.items[0].at(-1)

		assert.equal(t.row(record()).backgroundHighlight.gutterColor, '#23a55a')
		assert.equal(t.row(t.message({ author: t.users[t.ids.ME] })).backgroundHighlight, undefined)
		assert.equal(item().label, 'Stop Highlighting')
		item().action()
		await t.settle()
		assert.equal(t.row(record()).backgroundHighlight, undefined)
		assert.equal(item().label, 'Highlight Their Messages')
		item().action()
		assert.equal(t.jsonStorage.cache.removed.length, 0)
		t.set({ friends: false })
		assert.equal(t.row(record()).backgroundHighlight, undefined)
		item().action()
		assert.ok(t.row(record()).backgroundHighlight)
		t.channel.type = 1
		assert.equal(t.row(record()).backgroundHighlight, undefined)
	},
	async 'typo-fix'(t) {
		const id = (BigInt(Date.now() - 1420070400000) << 22n).toString()
		const own = t.message({ id, content: 'Thier going to https://thier.example', author: t.users[t.ids.ME] })
		t.stores.MessageStore.getMessages = () => ({ toArray: () => [own] })
		t.send('*their')
		assert.deepEqual({ ...t.log.sent.at(-1) }, { channelId: t.ids.CHANNEL, messageId: id, content: 'Their going to https://thier.example' })
		assert.equal(t.send('*sighs loudly at everything*'), '*sighs loudly at everything*')
		assert.equal(t.send('**bold**'), '**bold**')
		assert.equal(t.send('*zzzzzz'), '*zzzzzz')
		own.content = 'on my wya'
		t.send('way*')
		assert.equal(t.log.sent.at(-1).content, 'on my way')
	},
	async 'message-count'(t) {
		t.modules.HTTP.HTTP.get = async request => {
			t.log.requests.push(request)
			return { ok: true, status: 200, body: { total_results: 4213 } }
		}
		const menu = () => t.paths['modules/user_profile/native/UserProfileOverflowMenu.tsx'].default({ user: { id: t.ids.FRIEND } })
		const items = () => menu().props.children.props.items[0]
		assert.ok(!items().some(item => item.label === 'Message Count'))
		t.stores.SelectedChannelStore.getChannelId = () => t.ids.CHANNEL
		items().at(-1).action()
		await t.settle()
		assert.match(t.log.requests[0].url, /guilds\/\d+\/messages\/search/)
		assert.equal(t.log.requests[0].query.author_id, t.ids.FRIEND)
		assert.match(t.log.alerts[0].extraContent.props.children.props.children, /4.?213 messages in Server/)
	},
	async 'bot-gif-freeze'(t) {
		const proxy = 'https://media.discordapp.net/attachments/1/2/a.gif?ex=1&'
		const incoming = { id: '400000000000000001', channel_id: t.ids.CHANNEL, author: { bot: true }, attachments: [{ filename: 'a.gif', content_type: 'image/gif', proxy_url: proxy }], embeds: [{ type: 'gifv', video: {}, thumbnail: { url: 'https://tenor.com/x', proxy_url: 'https://images-ext-1.discordapp.net/external/x/y.png' } }] }
		const out = t.emit('MESSAGE_CREATE', { message: incoming })
		assert.equal(out.message.attachments[0].proxy_url, proxy + 'format=png')
		assert.equal(out.message.embeds[0].video, undefined)
		const human = t.emit('MESSAGE_CREATE', { message: { id: '2', channel_id: t.ids.CHANNEL, author: {}, attachments: [{ filename: 'a.gif', proxy_url: proxy }] } })
		assert.equal(human.message.attachments[0].proxy_url, proxy)
		await t.press(t.message(), 'Play GIF')
		assert.equal(t.log.dispatched[0].message.attachments[0].proxy_url, proxy)
		assert.ok(t.log.dispatched[0].message.embeds[0].video)
	},
	async 'link-drawer'(t) {
		t.modules.HTTP.HTTP.get = async () => ({ ok: true, status: 200, body: [{ content: 'see https://example.com/a, and (https://example.com/b) https://youtu.be/x_ __https://example.com/c__', author: { username: 'pal' } }] })
		await t.run('links')
		const rows = t.log.alerts[0].extraContent.props.children.props.children
		assert.deepEqual([...rows.map(row => row.props.label)], ['example.com/a · pal', 'example.com/b · pal', 'youtu.be/x_ · pal', 'example.com/c · pal'])
		rows[0].props.onPress()
		await t.settle()
		assert.equal(t.log.alerts[1].extraContent.props.children.props.children, 'https://example.com/a')
	},
	async 'reply-ping-control'(t) {
		assert.equal(t.emit('CREATE_PENDING_REPLY', { shouldMention: true }).shouldMention, false)
		assert.equal(t.emit('CREATE_SHALLOW_PENDING_REPLY', { shouldMention: true }).shouldMention, false)
		t.set({ pingMeOnReplies: true })
		const out = t.emit('MESSAGE_CREATE', { message: { author: { id: t.ids.FRIEND }, mentions: [], referenced_message: { author: { id: t.ids.ME } } } })
		assert.equal(out.message.mentions[0].id, t.ids.ME)
	},
	async kaomoji(t) {
		t.stores.SelectedChannelStore.getChannelId = () => t.ids.CHANNEL
		const button = t.inner(t.chatBar().props.children.props.children[0])
		assert.equal(button.type, 'ActionButton')
		button.props.onPress()
		const faces = t.log.alerts[0].extraContent.props.children
		faces[2].type(faces[2].props).props.onPress()
		assert.equal(t.log.inserted[0], 'ヽ(´▽`)/ ')
		faces[0].type(faces[0].props).props.onLongPress()
		assert.equal(t.log.sent.at(-1).content, '＞﹏＜')
	},
	async 'repeat-message'(t) {
		await t.press(t.message(), 'Send Again')
		assert.equal(t.log.sent.at(-1).content, 'hello')
	},
	async 'attachment-names'(t) {
		await t.press(t.message({ attachments: [{ filename: 'a.png' }] }), 'Attachment Names')
		assert.equal(t.log.alerts.length, 1)
	},
	async 'unsuppress-embeds'(t) {
		await t.press(t.message({ flags: 4 }), 'Restore Embeds')
		assert.equal(t.log.requests[0].body.flags, 0)
		const rows = t.rows(t.message({ embeds: [{ url: 'https://example.com' }] }))
		const removes = rows.filter(row => row.label === 'Remove Embeds')
		assert.equal(removes.length, 1)
		assert.equal(!!removes[0].native, false)
		assert.equal(removes[0].variant, 'danger')
		const labels = rows.map(row => row.label)
		assert.equal(labels.indexOf('Remove Embeds'), labels.indexOf('Delete Message') + 1)
	},
	async 'ignore-calls'(t) {
		const out = t.emit('CALL_CREATE', { channelId: t.ids.CHANNEL, ringing: [t.ids.ME] })
		assert.equal(out.ringing.length, 0)
		assert.match(t.log.requests[0].url, /stop-ringing/)
		const menu = () => t.paths['modules/user_profile/native/UserProfileOverflowMenu.tsx'].default({ user: { id: t.ids.FRIEND } })
		const item = () => menu().props.children.props.items[0].at(-1)
		assert.equal(item().label, 'Always Ring')
		item().action()
		assert.equal(t.jsonStorage.cache.allowed, t.ids.FRIEND)
		assert.equal(item().label, 'Stop Always Ringing')
		const before = t.log.requests.length
		t.emit('CALL_CREATE', { channelId: t.ids.CHANNEL, ringing: [t.ids.ME] })
		assert.equal(t.log.requests.length, before)
		render(t.definition.SettingsComponent({ api: t.api }))
	},
	async 'ignore-activities'(t) {
		t.set({ names: 'spotify' })
		assert.deepEqual(t.stores.LocalActivityStore.getActivities().map(a => a.name), ['Chess'])
		t.set({ games: true })
		assert.equal(t.stores.LocalActivityStore.getPrimaryActivity(), undefined)
	},
	async 'confirm-sticker'(t) {
		const pending = t.modules.sendStickers.sendStickers(t.ids.CHANNEL, ['1'])
		const buttons = t.log.alerts[0].actions.props.children
		buttons[0].props.onPress()
		assert.equal(await pending, 'sticker-sent')
	},
	async 'dm-streaks'(t) {
		t.channels.dm = { id: 'dm', type: 1, recipients: [t.ids.FRIEND] }
		for (const id of [t.ids.ME, t.ids.FRIEND]) t.emit('MESSAGE_CREATE', { message: { channel_id: 'dm', author: { id } } })
		assert.equal(t.jsonStorage.cache.streaks[t.ids.FRIEND].count, 1)
		const flame = t.dmRow('dm').props.children[0].props.children[1]
		assert.equal(t.inner(flame).props.children, '🔥1')
		assert.equal(t.inner(t.dmHeader('dm').props.children[0]).props.children, '🔥1')
		assert.equal(t.dmRow('other').props.children[0].props.children.length, 2)
		render(t.definition.SettingsComponent({ api: t.api }))
		t.channels.old = { id: 'old', type: 1, recipients: ['700'] }
		t.stores.PrivateChannelSortStore = { getPrivateChannelIds: () => ['old'] }
		const at = daysAgo => new Date(Date.now() - daysAgo * 86400000).toISOString()
		t.modules.HTTP.HTTP.get = async () => ({
			body: [0, 1, 2].flatMap(day => [t.ids.ME, '700'].map(id => ({ type: 0, timestamp: at(day), author: { id } }))),
		})
		await t.settle()
		assert.equal(t.jsonStorage.cache.streaks['700'].count, 3)
		assert.equal(t.jsonStorage.cache.streaks[t.ids.FRIEND].count, 1)
	},
	async 'friend-invites'(t) {
		render(t.definition.SettingsComponent({ api: t.api }))
		await t.settle()
		assert.deepEqual(t.log.loaded, ['invites'])
	},
	async 'quiet-hours'(t) {
		t.set({ from: '00:00', to: '23:59', guilds: [t.ids.GUILD] })
		await t.settle()
		render(t.definition.SettingsComponent({ api: t.api }))
		const now = new Date()
		if (!(now.getHours() === 23 && now.getMinutes() === 59)) assert.equal(t.log.requests[0].muted, true)
		t.set({ guilds: [] })
		await t.settle()
		assert.equal(t.log.requests.at(-1).muted, false)
		t.set({ muted: [t.ids.GUILD] })
		const before = t.log.requests.length
		t.stop()
		assert.equal(t.log.requests.length, before + 1)
		assert.equal(t.jsonStorage.cache.muted.length, 0)
	},
	async 'unit-converter'(t) {
		const row = t.row(t.message({ content: 'I ran 10 miles at 72F' }))
		assert.match(row.message.content.at(-1).content, /16\.1 km.*22\.2 °C/)
		assert.equal(t.row(t.message({ content: 'chapter 3 of 5' })).message.content.length, 1)
	},
	async dearrow(t) {
		t.emit('MESSAGE_CREATE', { message: { id: '1', channel_id: t.ids.CHANNEL, embeds: [{ url: 'https://youtu.be/dQw4w9WgXcQ', title: 'WOW', thumbnail: { url: 'x' } }] } })
		await t.settle()
		const embed = t.log.dispatched[0].message.embeds[0]
		assert.equal(embed.title, 'A iPhone review')
		assert.match(embed.thumbnail.url, /time=12/)
	},
	async 'scheduled-status'(t) {
		t.set({ schedule: '00:00 Working' })
		await t.settle()
		assert.equal(t.log.requests[0].value.text, 'Working')
		await t.settle()
		assert.equal(t.log.requests.length, 1)
		render(t.definition.SettingsComponent({ api: t.api }))
	},
	async 'show-more'(t) {
		const handlers = new t.MessagesHandlers()
		handlers.params
		const tap = id => handlers.handleTapMessage({ nativeEvent: { messageId: id } })
		const text = row => JSON.stringify(row.message.content)

		assert.equal(t.row(t.message({ content: 'short' })).message.content.length, 1)

		const long = t.message({ content: Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join('\n') })
		let folded = text(t.row(long))
		assert.match(folded, /line 15/)
		assert.doesNotMatch(folded, /line 16/)
		assert.match(folded, /Show more \(25 more lines\)/)

		tap(long.id)
		assert.equal(handlers.taps.length, 1)
		assert.equal(t.log.dispatched.at(-1).type, 'MESSAGE_UPDATE')
		const opened = t.row(long)
		assert.equal(opened.changeType, 2)
		assert.match(text(opened), /line 40.*Show less/)
		tap(long.id)
		assert.match(text(t.row(long)), /Show more/)

		t.set({ lines: '8' })
		assert.match(text(t.row(long)), /Show more \(32 more lines\)/)

		const code = t.message({ id: '400000000000000002', nodes: [{ type: 'codeBlock', lang: 'lua', content: Array.from({ length: 30 }, (_, i) => `x${i}`).join('\n') }] })
		folded = t.row(code).message.content
		assert.equal(folded[0].content.split('\n').length, 8)
		assert.match(JSON.stringify(folded), /Show code \(22 more lines\)/)

		const wall = t.message({ id: '400000000000000003', content: 'a'.repeat(2000) })
		assert.match(text(t.row(wall)), /Show more \(42 more lines\)/)

		const list = t.message({ id: '400000000000000004', nodes: [{ type: 'list', items: Array.from({ length: 20 }, (_, i) => [{ type: 'text', content: `item ${i + 1}` }]) }] })
		folded = text(t.row(list))
		assert.match(folded, /item 8/)
		assert.doesNotMatch(folded, /item 9"/)

		const mine = t.message({ id: '400000000000000005', content: 'b'.repeat(2000), author: t.users[t.ids.ME] })
		assert.doesNotMatch(text(t.row(mine)), /Show more/)
		t.set({ own: true })
		assert.match(text(t.row(mine)), /Show more/)

		const before = t.log.dispatched.length
		tap('999')
		assert.equal(t.log.dispatched.length, before)
	},
	async 'full-editor'(t) {
		const id = 'other'
		t.channels[id] = { id, type: 0, name: 'general' }
		t.stores.DraftStore = { getDraft: () => 'stored' }
		const bar = t.chatBar()
		const button = t.inner(bar.props.children.props.children[0])
		assert.equal(button.props.accessibilityLabel, 'Full-screen editor')

		const find = (node, match) => {
			if (Array.isArray(node)) return node.map(child => find(child, match)).find(Boolean)
			if (!node || typeof node !== 'object') return
			return match(node) ? node : find(node.props?.children, match)
		}
		t.chatInput.type({ channel: { id } })
		t.boxed.text = 'hello there'
		button.props.onPress()
		const [{ modal }] = t.pushed
		assert.equal(modal.props.channelId, id)

		const view = () => modal.modal(modal.props)
		const press = text => find(view(), node => node.props.text === text).props.onPress()
		const input = () => find(view(), node => node.type === 'TextInput')
		assert.equal(input().props.value, 'hello there')

		t.effects.splice(0).forEach(undo => undo())
		assert.equal(t.boxed.text, 'hello there')

		let tree = view()
		const field = find(tree, node => node.type === 'TextInput')
		field.props.onSelectionChange({ nativeEvent: { selection: { start: 0, end: 5 } } })
		find(tree, node => Array.isArray(node) || node.props.horizontal).props.children.find(tool => tool.props.text === 'Bold').props.onPress()
		t.effects.splice(0).forEach(undo => undo())
		assert.equal(t.boxed.text, '**hello** there')

		tree = view()
		find(tree, node => node.type === 'TextInput').props.onChangeText('')
		t.effects.splice(0).forEach(undo => undo())
		assert.equal(t.boxed.text, '')

		await t.settle()
		assert.equal(t.log.copied.length, 0)

		t.boxed.insertText = () => {}
		tree = view()
		find(tree, node => node.type === 'TextInput').props.onChangeText('keep me')
		t.effects.splice(0).forEach(undo => undo())
		await t.settle()
		assert.deepEqual([...t.log.copied], ['keep me'])

		press('Done')
		assert.deepEqual({ ...t.log.requests.at(-1) }, { method: 'pop', key: '1lyst4r.full-editor' })
		assert.equal(t.log.sent.length, 0)
	},
	async 'hang-up-timer'(t) {
		const overlay = t.youBar.type({}).props.children[1]
		const shown = () => t.inner(overlay)
		assert.equal(shown(), null)

		await t.run('hangup', '30')
		assert.equal(t.log.toasts.at(-1), 'Join a call first')

		t.joinVoice(t.ids.CHANNEL)
		const button = () => shown().props.children
		assert.equal(button().props.accessibilityLabel, 'Hang-up timer')

		let now = 1000000
		t.clock(() => now)
		await t.run('hangup', '30')
		assert.equal(t.log.toasts.at(-1), 'Leaving the call in 30 minutes')
		assert.equal(button().props.text, '30m')

		now += 29 * 60000
		t.emit('MESSAGE_CREATE', {})
		await t.settle()
		assert.equal(button().props.text, '1m')
		assert.equal(t.voiceChannel(), t.ids.CHANNEL)

		now += 2 * 60000
		t.emit('MESSAGE_CREATE', {})
		await t.settle()
		assert.equal(t.voiceChannel(), null)
		assert.equal(t.log.toasts.at(-1), 'Left the call')

		t.joinVoice(t.ids.CHANNEL)
		await t.run('hangup', '15')
		t.joinVoice(null)
		t.emit('MESSAGE_CREATE', {})
		await t.settle()
		t.joinVoice(t.ids.CHANNEL)
		assert.equal(button().props.accessibilityLabel, 'Hang-up timer')

		button().props.onPress()
		const rows = t.log.alerts.at(-1).extraContent.props.children.props.children
		assert.deepEqual(Array.from(rows, row => row.props.label), ['15 minutes', '30 minutes', '45 minutes', '1 hour', '2 hours'])
		await t.run('hangup', 'soon')
		assert.equal(t.log.toasts.at(-1), 'Give a number of minutes, like 30')
		await t.run('hangup', '0.5')
		assert.equal(t.log.toasts.at(-1), 'Give a number of minutes, like 30')
	},
	async 'sleepy-call'(t) {
		let now = 1000000
		t.clock(() => now)
		const settings = { deafened: '15', muted: 'off' }
		t.jsonStorage.cache = settings
		t.joinVoice(t.ids.CHANNEL)

		t.media.muted = true
		t.media.listener()
		now += 60 * 60000
		t.media.listener()
		await t.settle()
		assert.equal(t.voiceChannel(), t.ids.CHANNEL)

		t.media.deaf = true
		t.media.listener()
		now += 14 * 60000
		t.media.listener()
		await t.settle()
		assert.equal(t.voiceChannel(), t.ids.CHANNEL)

		t.media.deaf = false
		t.media.listener()
		now += 10 * 60000
		t.media.deaf = true
		t.media.listener()
		now += 14 * 60000
		t.media.listener()
		assert.equal(t.voiceChannel(), t.ids.CHANNEL)

		now += 2 * 60000
		t.media.listener()
		assert.equal(t.voiceChannel(), null)
		assert.equal(t.log.toasts.at(-1), 'Left the call to save battery')

		t.media.deaf = false
		t.media.muted = true
		settings.muted = '5'
		t.joinVoice(t.ids.CHANNEL)
		t.media.listener()
		now += 6 * 60000
		t.media.listener()
		assert.equal(t.voiceChannel(), null)

		t.media.muted = false
		t.joinVoice(t.ids.CHANNEL)
		t.media.listener()
		now += 120 * 60000
		t.media.listener()
		assert.equal(t.voiceChannel(), t.ids.CHANNEL)
		render(t.definition.SettingsComponent({ api: t.api }))
	},
	async 'repo-install'(t) {
		const React = t.react.React
		const thread = { id: '500000000000000001', guild_id: '1488282667781980220', name: 'My repo' }
		const parentChannel = { name: 'unofficial-repos' }
		const footers = ['list/ForumPostList', 'grid/ForumPostGrid'].map(kind => t.paths[`modules/forums/native/posts/${kind}Footer.tsx`].default)
		const create = (content, extra, footer = footers[0]) =>
			t.hooks.get(footer)({ type: footer, props: { thread, parentChannel, firstMessage: { content }, ...extra } })
		const mount = element => {
			const { type: InstallButton, props } = element.props.children[1]
			const useState = React.useState
			const useEffect = React.useEffect
			let value = 'ready'
			let mounted = false
			return () => {
				React.useState = () => [value, next => (value = next)]
				React.useEffect = effect => mounted || effect()
				try {
					return InstallButton(props).props
				} finally {
					mounted = true
					React.useState = useState
					React.useEffect = useEffect
				}
			}
		}

		const link = 'Get it: `https://repo.example/plugins/`.'
		for (const footer of footers) assert.equal(create(link, {}, footer).type, 'View')
		assert.equal(create(link, { parentChannel: { name: 'support' } }).type, footers[0])
		assert.equal(create(link, { thread: { ...thread, guild_id: t.ids.GUILD } }).type, footers[0])
		assert.equal(create('source: https://github.com/someone/repo').type, footers[0])
		assert.equal(create('', { firstMessage: null }).type, footers[0])

		const owned = mount(create('https://old.example/'))
		owned()
		await t.settle()
		assert.equal(owned().text, 'Installed')
		assert.equal(owned().disabled, true)

		const broken = mount(create('https://broken.example/'))
		await broken().onPress()
		assert.equal(t.log.toasts.at(-1), "Couldn't find a working repo or theme link in this post")
		assert.equal(t.log.alerts.length, 0)

		const fresh = mount(create(`${link} https://broken.example/`))
		await fresh().onPress()
		assert.equal(t.repos.length, 2)
		assert.equal(t.log.alerts.length, 1)
		const [add] = t.log.alerts[0].actions.props.children.flat()
		add.props.onPress()
		await t.settle()
		assert.deepEqual(t.repos.map(repo => [repo.url, repo.enabled]), [
			['valenced://internal', true],
			['https://old.example/index.json', false],
			['https://repo.example/plugins/', true],
		])
		assert.deepEqual(t.log.requests, [{ method: 'refresh', url: 'https://repo.example/plugins/' }])
		assert.equal(fresh().text, 'Installed')

		const again = mount(create('https://repo.example/plugins/index.json'))
		again()
		await t.settle()
		assert.equal(again().text, 'Installed')

		const themes = { parentChannel: { name: 'themes' } }
		const saved = t.legacyThemes.api.jsonStorage.cache.themes
		const hyperlink = '[Install](https://theme.example/dark.json?raw=1)'
		const theme = mount(create(hyperlink, themes))
		const addTheme = async () => {
			await theme().onPress()
			const { title, actions } = t.log.alerts.at(-1)
			assert.equal(title, 'Add this theme?')
			actions.props.children.flat()[0].props.onPress()
			await t.settle()
		}
		t.legacyThemes.started = false
		await addTheme()
		assert.equal(t.log.toasts.at(-1), 'Get Legacy Themes from Browse Plugins and turn it on first')
		assert.equal(theme().text, 'Install')
		t.legacyThemes.started = true
		await addTheme()
		assert.deepEqual(Object.keys(saved), ['https://old.example/theme.json', 'https://theme.example/dark.json?raw=1'])
		assert.equal(t.repos.length, 3)
		assert.equal(theme().text, 'Installed')

		const oldTheme = mount(create('https://old.example/theme.json', themes))
		oldTheme()
		await t.settle()
		assert.equal(oldTheme().text, 'Installed')
	},
	async 'theme-generator'(t) {
		const colors = t.themes[0].getColors({ raw: { BRAND_500: '#5865f2', PRIMARY_600: '#2b2d31', RED_400: '#ff0000' } })
		assert.deepEqual(Object.keys(colors.raw), ['BRAND_500', 'PRIMARY_600'])
		render(t.definition.SettingsComponent({}))
	},
}

const names = readdirSync('plugins').filter(
	name => name !== 'shared' && JSON.parse(readFileSync(`plugins/${name}/manifest.json`, 'utf8')).dist.script,
)
let failed = 0

for (const name of names) {
	try {
		assert.ok(tests[name], 'no test written')
		const instance = load(name)
		await tests[name](instance)
		const settings = instance.definition.SettingsComponent
		if (settings && name !== 'theme-generator') render(settings({ api: instance.api }))
		assert.deepEqual(instance.log.errors, [])
		instance.stop()
	} catch (error) {
		failed++
		console.log(`FAIL ${name}: ${error.message.split('\n').slice(0, 6).join('\n')}`)
	}
}

console.log(`${names.length - failed}/${names.length} plugins pass`)
process.exitCode = failed ? 1 : 0
