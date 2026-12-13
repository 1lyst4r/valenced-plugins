import { readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

const ME = '100000000000000001'
const FRIEND = '100000000000000002'
const CHANNEL = '200000000000000001'
const GUILD = '300000000000000001'

function load(name) {
	const log = { errors: [], toasts: [], alerts: [], requests: [], fetches: [], dispatched: [], sent: [], local: [], copied: [], inserted: [], profiles: [], shared: [], loaded: [] }
	const timers = []
	const handlers = {}
	const anyHandlers = []
	const avatars = {
		getUserAvatarURL: user => `https://cdn.discordapp.com/avatars/${user.id}/face.png`,
		getUserAvatarSource: user => ({ uri: `https://cdn.discordapp.com/avatars/${user.id}/face.png` }),
	}
	const media = {
		muted: false,
		video: true,
		isSelfMute() {
			return this.muted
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
		GuildStore: { getGuild: id => (id === GUILD ? guild : undefined), getGuilds: () => ({ [GUILD]: guild }) },
		MessageStore: { getMessage: (_, id) => messages[id] },
		SelectedChannelStore: { getChannelId: () => 'other' },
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

	const sheet = {
		default: () =>
			jsx('Wrapper', {
				children: jsx(ActionSheet, {
					children: [jsx('NativeGroup', { children: [jsx('NativeRow', { label: 'Delete Message', variant: 'danger' }), jsx('NativeRow', { label: 'Remove Embeds', native: true })] })],
				}),
			}),
	}
	const sent = log.sent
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
		Svg: { Svg: 'Svg', Circle: 'Circle' },
		getUserAvatarURL: avatars,
		getUserAvatarSource: avatars,
		toggleSelfMute: { toggleSelfMute: () => (media.muted = !media.muted) },
		useYouBarTotalHeight: { useYouBarTotalHeight: () => 80 },
		transitionToGuild: { transitionToGuild: guildId => log.requests.push({ method: 'guild', guildId }) },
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
		getBestActiveInputForChannelId: { getBestActiveInputForChannelId: () => ({ insertText: text => log.inserted.push(text) }) },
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

	const valenced = {
		react: {
			React: {
				useState: initial => [initial, () => {}],
				useEffect: effect => effect(),
				useRef: initial => ({ current: initial }),
				useReducer: () => [0, () => {}],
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
				View: 'View',
				Image: 'Image',
				Pressable: 'Pressable',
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
				Share: { share: value => log.shared.push(value) },
			},
			ReactJSXRuntime: { jsx, jsxs: jsx, Fragment: 'Fragment' },
		},
		components: { Page: { default: 'Page' } },
		externals: { ReactNativeClipboard: { Clipboard: { setString: text => log.copied.push(text) } } },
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
				ActionSheetActionCreators: { hideActionSheet() {} },
				AlertActionCreators: { openAlert: (key, element, onDismiss) => log.alerts.push({ key, onDismiss, ...element.props }), dismissAlert() {} },
			},
			common: { flux: { Dispatcher: { dispatch: payload => log.dispatched.push(payload) } } },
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
		btoa,
		fetch: async url => {
			log.fetches.push(url)
			return { ok: true, status: 200, json: async () => respond(url), arrayBuffer: async () => new ArrayBuffer(4) }
		},
	})

	const exports = vm.runInContext(readFileSync(`plugins/${name}/build/js/index.js`, 'utf8'), context)
	const definition = exports.default
	const jsonStorage = makeStorage(definition.jsonStorage?.default)
	const cleanups = []
	const themes = []
	const api = {
		cleanup: (...fns) => cleanups.push(...fns),
		plugin: { reportError: error => log.errors.push(String(error)), requireReload() {} },
		jsonStorage,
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
		jsonStorage,
		themes,
		settle,
		message,
		stores: Stores,
		modules,
		youBar,
		paths,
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
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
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
		t.definition.start({ cleanup() {}, jsonStorage: t.jsonStorage })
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
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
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
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
		assert.equal(item().label, 'Show Profile Picture')
		item().action()
		assert.equal(t.avatars.getUserAvatarURL(friend), `https://cdn.discordapp.com/avatars/${t.ids.FRIEND}/face.png`)
	},
	async 'media-lock'(t) {
		assert.equal(t.media.muted, true)
		assert.equal(t.log.dispatched.at(-1).enabled, false)
		assert.equal(t.emit('AUDIO_TOGGLE_SELF_MUTE', {}), undefined)
		assert.match(t.log.toasts.at(-1), /mic muted/)
		assert.equal(t.emit('MEDIA_ENGINE_SET_VIDEO_ENABLED', { enabled: true }), undefined)
		assert.ok(t.emit('MEDIA_ENGINE_SET_VIDEO_ENABLED', { enabled: false }))
		t.media.muted = false
		t.media.listener()
		await t.settle()
		assert.equal(t.media.muted, true)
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
		t.stores.MessageStore.getMessages = () => ({ toArray: () => [third, first, second] })
		await t.press(second, 'Multi Copy')
		const modal = t.log.alerts[0]
		const picker = modal.extraContent
		const rows = () => [t.inner(picker).props.children.props.children].flat(2).filter(Boolean)
		assert.equal(rows().map(row => row.props.label).join(), 'Show earlier,Pal,Pal')
		rows()[2].props.onPress()
		modal.actions.props.children[0].props.onPress()
		assert.equal(t.log.copied.at(-1), 'Pal: hi @Me :wave:\nPal: [map.png]')
		rows()[1].props.onPress()
		rows()[2].props.onPress()
		modal.actions.props.children[0].props.onPress()
		assert.equal(t.log.copied.length, 1)
		rows()[0].props.onPress()
		t.set({ names: false })
		rows()[1].props.onPress()
		modal.actions.props.children[0].props.onPress()
		assert.equal(t.log.copied.at(-1), 'hi @Me :wave:')
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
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
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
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
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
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
		render(t.definition.SettingsComponent({}))
		await t.settle()
		assert.deepEqual(t.log.loaded, ['invites'])
	},
	async 'quiet-hours'(t) {
		t.set({ from: '00:00', to: '23:59', guilds: [t.ids.GUILD] })
		await t.settle()
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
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
		render(t.definition.SettingsComponent({ api: { jsonStorage: t.jsonStorage } }))
	},
	async 'theme-generator'(t) {
		const colors = t.themes[0].getColors({ raw: { BRAND_500: '#5865f2', PRIMARY_600: '#2b2d31', RED_400: '#ff0000' } })
		assert.deepEqual(Object.keys(colors.raw), ['BRAND_500', 'PRIMARY_600'])
		render(t.definition.SettingsComponent({}))
	},
}

const names = readdirSync('plugins')
let failed = 0

for (const name of names) {
	try {
		assert.ok(tests[name], 'no test written')
		const instance = load(name)
		await tests[name](instance)
		const settings = instance.definition.SettingsComponent
		if (settings && name !== 'theme-generator') render(settings({ api: { jsonStorage: instance.jsonStorage } }))
		assert.deepEqual(instance.log.errors, [])
		instance.stop()
	} catch (error) {
		failed++
		console.log(`FAIL ${name}: ${error.message.split('\n').slice(0, 6).join('\n')}`)
	}
}

console.log(`${names.length - failed}/${names.length} plugins pass`)
process.exitCode = failed ? 1 : 0
