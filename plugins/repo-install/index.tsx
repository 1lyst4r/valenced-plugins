// Imports
import { Design } from '@valenced/discord/design'
import { isPluginStarted, pList } from '@valenced/plugins/_'
import { listRepos, refreshRepo, setRepos } from '@valenced/plugins/_/repositories'
import { afterJSX } from '@valenced/react/jsx-runtime'
import { getErrorStack } from '@valenced/utils/error'
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import type { JsonStorage } from '@valenced/json-storage'
import type { Channel, Message } from '../shared/stores'
import type { SharedApi } from '../shared'

// Types
interface FooterProps {
	thread: Channel
	parentChannel?: Channel
	firstMessage?: Message | null
}

interface Source {
	url: string
	name: string
	theme?: object
}

type ThemeStorage = JsonStorage<{ themes: Record<string, object> }>

type Status = 'ready' | 'checking' | 'adding' | 'added'

// Variables
let lib: SharedApi
let report: (error: unknown) => void
const SERVER = '1488282667781980220'
const LEGACY_THEMES = 'valenced.themes.legacy'
const FOOTERS = [
	'modules/forums/native/posts/list/ForumPostListFooter.tsx',
	'modules/forums/native/posts/grid/ForumPostGridFooter.tsx',
]
const NOT_REPOS = /^https:\/\/([\w-]+\.)*(github\.com|discord\.com|discord\.gg|discordapp\.com|discordapp\.net|youtube\.com|youtu\.be|tenor\.com|imgur\.com)(\/|$)/i
const LABELS: Record<Status, string> = { ready: 'Install', checking: 'Checking', adding: 'Installing', added: 'Installed' }

// Functions
const isJson = (link: string) => /\.json(\?|$)/i.test(link)

const plain = (link: string) => link.replace(/\/(index\.json)?$/i, '')

function findLinks(content: string) {
	const links = (content.match(/https:\/\/[^\s<>()[\]`"'|]+/gi) ?? [])
		.map(link => link.replace(/[.,;:!?*_~]+$/, ''))
		.filter(link => isJson(link) || !NOT_REPOS.test(link))
	return [...new Set(links)].sort((a, b) => Number(isJson(b)) - Number(isJson(a)))
}

async function findSource(links: string[]): Promise<Source | undefined> {
	for (const url of links) {
		try {
			const file = await (await fetch(url)).json()
			if (file?.format === 1 && file.plugins) return { url, name: String(file.name) }
			if (file?.spec === 2 && typeof file.name === 'string') return { url, name: file.name, theme: file }
		} catch {
			continue
		}
	}
}

async function addRepo(url: string) {
	const repos = (await listRepos()).filter(repo => !repo.internal)
	if (!repos.some(repo => plain(repo.url) === plain(url)))
		await setRepos([...repos.map(repo => ({ url: repo.url, enabled: repo.enabled })), { url, enabled: true }])
}

function themeStorage() {
	const legacy = pList.get(LEGACY_THEMES)
	return legacy && isPluginStarted(legacy) ? (legacy.api as unknown as { jsonStorage: ThemeStorage }).jsonStorage : undefined
}

async function isAdded(links: string[]) {
	const themes = (await themeStorage()?.get())?.themes ?? {}
	if (links.some(link => link in themes)) return true
	return (await listRepos()).some(repo => links.some(link => plain(link) === plain(repo.url)))
}

// Components
function InstallButton({ links }: { links: string[] }) {
	const [status, setStatus] = useState<Status>('ready')

	useEffect(() => {
		isAdded(links)
			.then(added => {
				if (added) setStatus('added')
			})
			.catch(report)
	}, [])

	const add = async ({ url, theme }: Source) => {
		const storage = themeStorage()
		if (theme && !storage) {
			lib.ui.toast('Get Legacy Themes from Browse Plugins and turn it on first')
			return
		}

		setStatus('adding')
		try {
			if (theme) await storage!.set({ themes: { [url]: theme } })
			else await addRepo(url)
		} catch (error) {
			setStatus('ready')
			lib.ui.toast(`Couldn't add the ${theme ? 'theme' : 'repo'}`)
			report(error)
			return
		}
		setStatus('added')
		if (theme) {
			lib.ui.toast('Theme added. Restart Discord, then pick it in Themes')
			return
		}
		refreshRepo(url).then(
			() => lib.ui.toast('Repo added, its plugins are in Browse Plugins'),
			() => lib.ui.toast("Repo added, but its plugins didn't load. Refresh Browse Plugins"),
		)
	}

	const press = async () => {
		setStatus('checking')
		const source = await findSource(links)
		setStatus('ready')
		if (!source) {
			lib.ui.toast("Couldn't find a working repo or theme link in this post")
			return
		}
		const kind = source.theme ? 'theme' : 'repo'
		lib.ui.alert(
			'repo-install',
			`Add this ${kind}?`,
			`${source.name}\n${source.url}\n\nValenced doesn't check unofficial ${kind}s. Only add ones you trust.`,
			[
				{ text: `Add ${kind}`, variant: 'primary', onPress: () => void add(source) },
				{ text: 'Cancel' },
			],
		)
	}

	return <Design.Button size="sm" variant="active" text={LABELS[status]} disabled={status !== 'ready'} onPress={press} />
}

// Plugin
export default plugin({
	start({ shared, cleanup, plugin }) {
		lib = shared
		report = error => plugin.reportError(getErrorStack(error))

		for (const path of FOOTERS)
			cleanup(
				lib.dmrow.onModule(path, module => {
					cleanup(
						afterJSX(module.default, (element: any) => {
							const { thread, parentChannel, firstMessage } = element.props as FooterProps
							if (thread.guild_id !== SERVER || !/unofficial|theme/i.test(parentChannel?.name ?? '')) return element
							const links = findLinks(firstMessage?.content ?? '')
							if (!links.length) return element
							return (
								<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
									<View style={{ flex: 1 }}>{element}</View>
									<InstallButton key={thread.id} links={links} />
								</View>
							)
						}),
					)
				}),
			)
	},
})
