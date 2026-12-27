import { parentPort, workerData } from 'node:worker_threads'
import { getLlama, LlamaChatSession } from 'node-llama-cpp'
const llama = await getLlama({ gpu: false, build: 'never' })
const model = await llama.loadModel({ modelPath: workerData })
const context = await model.createContext({
  contextSize: 1024,
  threads: process.env.RAILWAY_ENVIRONMENT_ID ? 1 : 3,
})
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
    const { id, system, input, options, clauses, deadline } = job
    let value = ''
    if (Date.now() < deadline) {
      const session = new LlamaChatSession({ contextSequence, systemPrompt: system })
      try {
        const rules = (clauses || [options]).map((choices) => {
          const alternatives = choices
            .filter(Boolean)
            .map((x) => JSON.stringify(x))
            .join(' | ')
          return '(' + alternatives + ')' + (choices.includes('') ? '?' : '')
        })
        const grammar = await llama.createGrammar({ grammar: 'root ::= ' + rules.join(' ') })
        value = await session.prompt(input, {
          grammar,
          maxTokens: job.maxTokens,
          temperature: clauses ? 0.8 : options.includes('NEGATIVE') ? 0 : 0.35,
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
