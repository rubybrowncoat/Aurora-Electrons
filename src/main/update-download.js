import { createHash, randomUUID } from 'crypto'
import { link, open, unlink } from 'fs/promises'
import path from 'path'

import { REPO_URL } from '../renderer/utilities/app-updates'

// GitHub normally redirects once, to a signed address at its release file host. Never follow a second redirect or take an address from a release or a window.
const requestFile = async (fetchFile, url, signal) => {
  const options = { signal, redirect: 'manual', credentials: 'omit', cache: 'no-store', headers: { 'User-Agent': 'Aurora-Electrons', 'Accept-Encoding': 'identity' } }
  const response = await fetchFile(url, options)

  if (response.status !== 302) return response

  await response.body?.cancel()
  const target = new URL(response.headers.get('location'))

  if (target.origin !== 'https://release-assets.githubusercontent.com' || target.username || target.password) throw new Error('Unexpected release file host')

  return fetchFile(target.href, options)
}

// The caller passes only a validated package from the main process's record. Keep the temporary file in Downloads so a hard link can publish it atomically without replacing an existing file.
export const saveUpdate = async ({ fetchFile, downloads, tag, asset, signal, report }) => {
  const { name, size, digest } = asset
  const result = { phase: 'failed', reason: 'disk' }
  let temporary
  let file

  try {
    const folder = downloads()

    temporary = path.join(folder, `.${name}.${randomUUID()}.part`)
    file = await open(temporary, 'wx+', 0o600)
    try {
      signal.throwIfAborted()
      result.reason = 'network'
      const response = await requestFile(fetchFile, `${REPO_URL}/releases/download/${tag}/${name}`, signal)

      if (response.status !== 200 || !response.body) {
        await response.body?.cancel()

        return result
      }

      let received = 0
      let percent = 0

      for await (const chunk of response.body) {
        signal.throwIfAborted()
        received += chunk.byteLength
        if (received > size) {
          result.reason = 'size'

          return result
        }

        result.reason = 'disk'
        await file.writeFile(chunk)
        result.reason = 'network'
        const next = Math.floor(received * 100 / size)

        if (next !== percent) {
          percent = next
          report({ received })
        }
      }

      signal.throwIfAborted()
      result.reason = 'disk'
      if (received !== size || (await file.stat()).size !== size) {
        result.reason = 'size'

        return result
      }

      // Verify the bytes in the file, not just the chunks handed to the writer.
      const hash = createHash('sha256')

      for await (const chunk of file.createReadStream({ start: 0, end: size - 1, autoClose: false })) {
        signal.throwIfAborted()
        hash.update(chunk)
      }

      if (`sha256:${hash.digest('hex')}` !== digest) {
        result.reason = 'digest'

        return result
      }
    } finally {
      await file.close()
    }

    signal.throwIfAborted()
    report({ phase: 'saving' })
    result.reason = 'disk'
    await link(temporary, path.join(folder, name))
    result.phase = 'saved'
    result.reason = null
  } catch (error) {
    if (signal.aborted) {
      result.phase = signal.reason === 'cancelled' ? 'cancelled' : 'failed'
      result.reason = signal.reason
    } else if (error.code === 'EEXIST' && file) {
      result.reason = 'exists'
    }
  } finally {
    if (file) {
      try {
        await unlink(temporary)
        result.removed = true
      } catch (error) {
        result.leftover = path.basename(temporary)
      }
    }
  }

  return result
}
