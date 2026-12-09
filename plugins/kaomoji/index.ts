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
				[
					{
						name: 'kaomoji',
						description: 'Send a kaomoji',
						options: [
							{
								name: 'face',
								description: 'Which kaomoji',
								required: true,
								choices: Object.entries(faces).map(([name, face]) => ({ name: `${name} ${face}`, value: name })),
							},
							{ name: 'message', description: 'Text to put before it' },
						],
						run: values => {
							const face = faces[values.face ?? ''] ?? values.face ?? ''
							return `${values.message ?? ''} ${face}`.trim()
						},
					},
				],
				error => plugin.reportError(error),
			),
		)
	},
})
