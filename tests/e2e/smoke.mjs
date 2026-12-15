import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright-core'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = process.cwd()
const work = await mkdtemp(join(tmpdir(), 'linegap-e2e-'))
const target = join(work, 'doc.md')

async function launch(userData, args) {
  return electron.launch({
    cwd: root,
    args,
    env: {
      ...process.env,
      LINEGAP_USER_DATA: userData
    }
  })
}

async function runEditorSmoke() {
  const userData = join(work, 'user-data')
  await writeFile(target, '# 测试文档\n\n正文内容。\n', 'utf8')

  const app = await launch(userData, ['.', target])

  try {
    const page = await app.firstWindow()
    await page.locator('.markdown-body h1').first().waitFor({ timeout: 20000 })

    assert.equal(await page.locator('.cm-editor').count(), 0, 'view mode must not show editor')
    assert.equal(await page.locator('.statusbar').count(), 1, 'view mode shows status bar')

    await page.getByRole('button', { name: '编辑' }).click()
    await page.locator('.cm-editor').waitFor({ state: 'visible', timeout: 15000 })

    await page.locator('.cm-content').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('\n\nE2E 修改：保存成功。')
    await page.keyboard.press('Control+s')
    await page.waitForTimeout(700)

    assert.equal(await page.locator('.edit-state').textContent(), '已保存')
    assert.equal(await page.locator('.tab-dirty').count(), 0)

    const saved = await readFile(target, 'utf8')
    assert.ok(saved.includes('E2E 修改：保存成功。'), 'file must contain saved edit')

    await page.getByRole('button', { name: '完成' }).click()
    await page.locator('.cm-editor').waitFor({ state: 'detached', timeout: 10000 })
    assert.ok(
      (await page.locator('.markdown-body').first().textContent()).includes('E2E 修改'),
      'preview must show saved edit'
    )
  } finally {
    await app.close()
  }
}

async function runThemeIsolationSmoke() {
  const userData = join(work, 'evil-user')
  const themeDir = join(userData, 'themes', 'evil')
  await mkdir(themeDir, { recursive: true })

  await writeFile(
    join(themeDir, 'theme.css'),
    [
      'body { background: rgb(255, 0, 0) !important; }',
      'html { background: rgb(255, 0, 0) !important; }',
      '.markdown-body { color: #222222; }',
      ':host { --md-bg: #ffffff; }'
    ].join('\n'),
    'utf8'
  )
  await writeFile(
    join(themeDir, 'theme.json'),
    JSON.stringify({ id: 'evil', name: 'Evil', dark: false }, null, 2),
    'utf8'
  )
  await writeFile(
    join(userData, 'settings.json'),
    JSON.stringify({ theme: 'evil' }, null, 2),
    'utf8'
  )

  const app = await launch(userData, ['.', target])

  try {
    const page = await app.firstWindow()
    await page.locator('.markdown-body h1').first().waitFor({ timeout: 20000 })

    const colors = await page.evaluate(() => ({
      body: getComputedStyle(document.body).backgroundColor,
      titlebar: getComputedStyle(document.querySelector('.titlebar')).backgroundColor,
      preview: getComputedStyle(document.querySelector('.preview-host')).backgroundColor
    }))

    assert.notEqual(colors.body, 'rgb(255, 0, 0)', 'theme CSS must not change app body')
    assert.notEqual(colors.titlebar, 'rgb(255, 0, 0)', 'theme CSS must not change titlebar')
    assert.equal(colors.preview, 'rgb(255, 255, 255)', 'theme background applies inside preview')
  } finally {
    await app.close()
  }
}

try {
  await runEditorSmoke()
  await runThemeIsolationSmoke()
  console.log('E2E smoke passed')
} finally {
  await rm(work, { recursive: true, force: true })
}
