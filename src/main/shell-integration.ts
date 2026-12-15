import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'

const CLASSES_ROOT = 'HKCU\\Software\\Classes'
const REGISTERED_APPLICATIONS = 'HKCU\\Software\\RegisteredApplications'
const CAPABILITIES_KEY = 'HKCU\\Software\\LineGap\\Capabilities'
const APP_REGISTRATION_NAME = 'LineGap'
const PROGID_MARKDOWN = 'LineGap.Markdown'
const PROGID_TEXT = 'LineGap.Text'
const INTEGRATION_KEY = 'HKCU\\Software\\LineGap\\Integration'
const INTEGRATION_SCHEMA = '4'

function integrationToken(exePath: string): string {
  let hash = 2166136261
  const value = exePath.toLowerCase()
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `${INTEGRATION_SCHEMA}-${(hash >>> 0).toString(16)}`
}

function isIntegrationCurrent(exePath: string): boolean {
  try {
    const output = execFileSync(
      'reg.exe',
      ['query', INTEGRATION_KEY, '/v', 'Key'],
      { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    )
    return output.includes(integrationToken(exePath))
  } catch {
    return false
  }
}

interface MenuEntry {
  key: string
  label: string
  command: string
}

function runReg(args: string[], ignoreError = false): void {
  try {
    execFileSync('reg.exe', args, {
      windowsHide: true,
      stdio: 'ignore'
    })
  } catch (error) {
    if (!ignoreError) throw error
  }
}

function entryKey(path: string): string {
  return `${CLASSES_ROOT}\\${path}`
}

function quote(value: string): string {
  return `"${value}"`
}

function addValue(
  key: string,
  valueName: string | null,
  type: 'REG_SZ' | 'REG_DWORD',
  data?: string | number
): void {
  const args = ['add', key, valueName === null ? '/ve' : '/v', ...(valueName === null ? [] : [valueName])]
  args.push('/t', type)
  if (data !== undefined) args.push('/d', String(data))
  args.push('/f')
  runReg(args)
}

function addMenuEntry(entry: MenuEntry, exePath: string): void {
  const key = entryKey(entry.key)
  runReg(['add', key, '/ve', '/t', 'REG_SZ', '/d', entry.label, '/f'])
  runReg(['add', key, '/v', 'Icon', '/t', 'REG_SZ', '/d', `"${exePath}",0`, '/f'])
  runReg(['add', `${key}\\command`, '/ve', '/t', 'REG_SZ', '/d', entry.command, '/f'])
}

export function shellMenuEntries(exePath: string): MenuEntry[] {
  const app = quote(exePath)

  return [
    {
      key: 'DesktopBackground\\Shell\\LineGapNewMarkdown',
      label: '新建行隙 Markdown 笔记',
      command: `${app} --new markdown`
    },
    {
      key: 'DesktopBackground\\Shell\\LineGapNewText',
      label: '新建行隙文本笔记',
      command: `${app} --new text`
    },
    {
      key: 'Directory\\Background\\shell\\LineGapNewMarkdown',
      label: '在此处新建行隙 Markdown 笔记',
      command: `${app} --new markdown --dir "%V"`
    },
    {
      key: 'Directory\\Background\\shell\\LineGapNewText',
      label: '在此处新建行隙文本笔记',
      command: `${app} --new text --dir "%V"`
    },
    {
      key: 'Directory\\shell\\LineGapNewMarkdown',
      label: '在此文件夹新建行隙 Markdown 笔记',
      command: `${app} --new markdown --dir "%1"`
    },
    {
      key: 'Directory\\shell\\LineGapNewText',
      label: '在此文件夹新建行隙文本笔记',
      command: `${app} --new text --dir "%1"`
    }
  ]
}

function registerMenus(exePath: string): void {
  for (const entry of shellMenuEntries(exePath)) {
    try {
      addMenuEntry(entry, exePath)
    } catch {
      // 注册表写入可能被安全软件拦截；应用本身仍可正常使用
    }
  }
}

function notifyShell(): void {
  try {
    execFileSync('ie4uinit.exe', ['-show'], {
      windowsHide: true,
      stdio: 'ignore'
    })
  } catch {
    // 刷新图标缓存失败不影响注册本身
  }
}

function registerShellNew(exePath: string): void {
  const command = `"${exePath}" --shell-new "%1"`
  const icon = `"${exePath}",0`

  for (const [ext, itemName] of [
    ['.md', '行隙 Markdown 笔记'],
    ['.txt', '行隙文本笔记']
  ] as const) {
    const key = `${CLASSES_ROOT}\\${ext}\\ShellNew`
    addValue(key, 'Command', 'REG_SZ', command)
    addValue(key, 'ItemName', 'REG_SZ', itemName)
    addValue(key, 'IconPath', 'REG_SZ', icon)
  }
}

export function registerFileIntegration(exePath: string): void {
  const exeName = basename(exePath)
  const icon = `"${exePath}",0`
  const openCommand = `"${exePath}" "%1"`

  // 默认应用能力：让行隙出现在「默认应用」和「打开方式」里
  addValue(CAPABILITIES_KEY, null, 'REG_SZ', '行隙 LineGap 文本工作台')
  addValue(CAPABILITIES_KEY, 'ApplicationName', 'REG_SZ', APP_REGISTRATION_NAME)
  addValue(
    CAPABILITIES_KEY,
    'ApplicationDescription',
    'REG_SZ',
    '行隙 LineGap：Markdown、纯文本与代码的本地阅读和编辑工具'
  )
  addValue(CAPABILITIES_KEY, 'ApplicationIcon', 'REG_SZ', icon)

  const fileAssocKey = `${CAPABILITIES_KEY}\\FileAssociations`
  addValue(fileAssocKey, '.md', 'REG_SZ', PROGID_MARKDOWN)
  addValue(fileAssocKey, '.markdown', 'REG_SZ', PROGID_MARKDOWN)
  addValue(fileAssocKey, '.txt', 'REG_SZ', PROGID_TEXT)

  addValue(REGISTERED_APPLICATIONS, APP_REGISTRATION_NAME, 'REG_SZ', 'Software\\LineGap\\Capabilities')

  for (const [progId, label] of [
    [PROGID_MARKDOWN, 'Markdown 文档'],
    [PROGID_TEXT, '文本文档']
  ] as const) {
    const key = `${CLASSES_ROOT}\\${progId}`
    addValue(key, null, 'REG_SZ', label)
    addValue(key, 'FriendlyTypeName', 'REG_SZ', label)
    addValue(`${key}\\DefaultIcon`, null, 'REG_SZ', icon)
    addValue(`${key}\\shell\\open\\command`, null, 'REG_SZ', openCommand)
  }

  // Applications\<exe> 让资源管理器「打开方式」直接列出「行隙」
  const appKey = `${CLASSES_ROOT}\\Applications\\${exeName}`
  addValue(appKey, null, 'REG_SZ', '行隙')
  addValue(appKey, 'FriendlyAppName', 'REG_SZ', '行隙')
  addValue(appKey, 'ApplicationName', 'REG_SZ', '行隙')
  addValue(appKey, 'ApplicationCompany', 'REG_SZ', 'liupo')
  addValue(appKey, 'ApplicationIcon', 'REG_SZ', icon)
  addValue(`${appKey}\\DefaultIcon`, null, 'REG_SZ', icon)
  addValue(`${appKey}\\shell\\open\\command`, null, 'REG_SZ', openCommand)

  for (const ext of ['.md', '.markdown', '.txt']) {
    addValue(`${appKey}\\SupportedTypes`, ext, 'REG_SZ')
  }

  // 文件扩展名的「打开方式」候选与 ProgID 默认值（不改 UserChoice）
  addValue(`${CLASSES_ROOT}\\.md\\OpenWithProgids`, PROGID_MARKDOWN, 'REG_SZ')
  addValue(`${CLASSES_ROOT}\\.markdown\\OpenWithProgids`, PROGID_MARKDOWN, 'REG_SZ')
  addValue(`${CLASSES_ROOT}\\.txt\\OpenWithProgids`, PROGID_TEXT, 'REG_SZ')
  addValue(`${CLASSES_ROOT}\\.md`, null, 'REG_SZ', PROGID_MARKDOWN)
  addValue(`${CLASSES_ROOT}\\.markdown`, null, 'REG_SZ', PROGID_MARKDOWN)

  // 放进桌面/文件夹右键的「新建」子菜单：点击后由行隙创建并打开文件
  registerShellNew(exePath)
}

export function registerShellMenus(exePath: string, force = false): void {
  if (!force && isIntegrationCurrent(exePath)) return

  registerMenus(exePath)
  try {
    registerFileIntegration(exePath)
  } catch {
    // 能力注册失败时仍保留右键新建菜单
  }
  try {
    addValue(INTEGRATION_KEY, 'Key', 'REG_SZ', integrationToken(exePath))
  } catch {
    // 忽略标记写入失败，下次启动会重新注册
  }
  notifyShell()
}

export function unregisterShellMenus(exePath?: string): void {
  const entries = shellMenuEntries(exePath ?? process.execPath)
  for (const entry of entries) {
    runReg(['delete', entryKey(entry.key), '/f'], true)
  }

  runReg(['delete', 'HKCU\\Software\\LineGap', '/f'], true)
  runReg(['delete', REGISTERED_APPLICATIONS, '/v', APP_REGISTRATION_NAME, '/f'], true)
  runReg(['delete', `${CLASSES_ROOT}\\${PROGID_MARKDOWN}`, '/f'], true)
  runReg(['delete', `${CLASSES_ROOT}\\${PROGID_TEXT}`, '/f'], true)
  if (exePath) {
    runReg(['delete', `${CLASSES_ROOT}\\Applications\\${basename(exePath)}`, '/f'], true)
  }
  runReg(['delete', `${CLASSES_ROOT}\\.md\\OpenWithProgids`, '/v', PROGID_MARKDOWN, '/f'], true)
  runReg(['delete', `${CLASSES_ROOT}\\.markdown\\OpenWithProgids`, '/v', PROGID_MARKDOWN, '/f'], true)
  runReg(['delete', `${CLASSES_ROOT}\\.txt\\OpenWithProgids`, '/v', PROGID_TEXT, '/f'], true)
  runReg(['delete', `${CLASSES_ROOT}\\.md\\ShellNew`, '/f'], true)
  runReg(['delete', `${CLASSES_ROOT}\\.txt\\ShellNew`, '/f'], true)
  notifyShell()
}
