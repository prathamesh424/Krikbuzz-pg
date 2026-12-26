import { mkdir, writeFile, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const url =
  'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf?download=true'
const size = 491400032,
  batch = 8 * 1024 * 1024
const file = Buffer.alloc(size)
let offset = 0
async function download() {
  while (offset < size) {
    const start = offset,
      end = Math.min(size - 1, start + batch - 1)
    offset += batch
    for (let i = 0; i < 5; i++) {
      try {
        const response = await fetch(url, {
          headers: { Range: 'bytes=' + start + '-' + end },
          signal: AbortSignal.timeout(50000),
        })
        if (response.status !== 206) throw Error('HTTP ' + response.status)
        const chunk = Buffer.from(await response.arrayBuffer())
        if (chunk.length !== end - start + 1) throw Error('Incomplete chunk')
        chunk.copy(file, start)
        console.log('Chunk', start / batch + 1, 'of', Math.ceil(size / batch))
        break
      } catch (e) {
        if (i === 4) throw e
        console.warn(e.message, e.cause?.message ?? '')
      }
    }
  }
}
await Promise.all(Array.from({ length: 4 }, download))
if (
  createHash('sha256').update(file).digest('hex') !==
  '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db'
)
  throw Error('Model checksum failed')
await mkdir('data', { recursive: true })
await writeFile('data/model.tmp', file)
await rename('data/model.tmp', 'data/verified.gguf')
console.log('Local model verified')
