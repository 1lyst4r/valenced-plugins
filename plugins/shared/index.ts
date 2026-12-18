// Imports
import * as channelsheet from './channelsheet'
import * as chatbar from './chatbar'
import * as commands from './commands'
import * as destinations from './destinations'
import * as dmrow from './dmrow'
import * as guildmenu from './guildmenu'
import * as modules from './modules'
import * as patch from './patch'
import * as profilemenu from './profilemenu'
import * as rows from './rows'
import * as settings from './settings'
import * as sheet from './sheet'
import * as stores from './stores'
import * as taps from './taps'
import * as text from './text'
import * as ui from './ui'
import * as youbar from './youbar'

// Variables
const shared = {
	channelsheet,
	chatbar,
	commands,
	destinations,
	dmrow,
	guildmenu,
	modules,
	patch,
	profilemenu,
	rows,
	settings,
	sheet,
	stores,
	taps,
	text,
	ui,
	youbar,
}

// Plugin
export default plugin({
	start({ decorate }) {
		decorate(plugin => {
			plugin.api.shared = shared
		})
	},
})

// Types
export type SharedApi = typeof shared

declare module '@valenced/plugins/types' {
	interface PluginApi {
		shared: SharedApi
	}
}
