// Imports
import { registerCommands } from '../../shared/commands'

// Variables
const faces: Record<string, string> = {
	dissatisfaction: '＞﹏＜',
	smug: 'ಠ_ಠ',
	happy: 'ヽ(´▽`)/',
	crying: 'ಥ_ಥ',
	angry: 'ヽ(｀Д´)ﾉ',
	anger: 'ヽ(ｏ`皿′ｏ)ﾉ',
	joy: '<(￣︶￣)>',
	blush: '૮ ˶ᵔ ᵕ ᵔ˶ ა',
	confused: '(•ิ_•ิ)?',
	sleeping: '(ᴗ_ᴗ)',
	laughing: 'o(≧▽≦)o',
}

// Plugin
export default plugin({
	start({ cleanup, plugin }) {
		cleanup(
			registerCommands(
				Object.entries(faces).map(([name, face]) => ({
					name,
					description: face,
					option: { name: 'message', description: 'Text to put before it' },
					run: value => `${value} ${face}`.trim(),
				})),
				error => plugin.reportError(error),
			),
		)
	},
})
