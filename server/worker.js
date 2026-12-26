import { parentPort, workerData } from 'node:worker_threads'
import { getLlama, LlamaChatSession } from 'node-llama-cpp'
const llama = await getLlama({ gpu: false, build: 'never' })
const model = await llama.loadModel({ modelPath: workerData })
const context = await model.createContext({ contextSize: 1024, threads: process.env.RAILWAY_ENVIRONMENT_ID ? 1 : 3 })
const contextSequence = context.getSequence()
let queue = Promise.resolve()
parentPort.on('message', (job) => {
  queue = queue.then(async () => {
    if (job.close) {
      await context.dispose()
      await model.dispose()
      await llama.dispose()
      parentPort.close()
      return
    }
    const { id, system, input, options, deadline } = job
    let value = ''
    if (Date.now() < deadline) {
      const session = new LlamaChatSession({ contextSequence, systemPrompt: system })
      try {
        const grammar = await llama.createGrammar({
          grammar: 'root ::= ' + options.map((x) => JSON.stringify(x)).join(' | '),
        })
        value = await session.prompt(input, {
          grammar,
          maxTokens: job.maxTokens,
          temperature: options.includes('NEGATIVE') ? 0 : 0.35,
        })
      } catch (e) {
        console.warn('Inference:', e.message)
      } finally {
        session.dispose({ disposeSequence: false })
      }
    }
    parentPort.postMessage({ id, value })
  })
})
parentPort.postMessage({ id: 0 })
