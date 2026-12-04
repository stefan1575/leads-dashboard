// Runs the app against this checkout's own fresh local stack until stopped: node scripts/serve.ts
import { spawn } from 'node:child_process'
import { destroyStack, freePort, freshStack, stackEnv } from './stack.ts'

const stack = freshStack()
const port = await freePort()
const app = spawn(
  `pnpm exec vite dev --host 127.0.0.1 --port ${String(port)} --strictPort`,
  {
    shell: true,
    stdio: 'inherit',
    env: stackEnv(stack, port),
  },
)
console.log(
  JSON.stringify({
    app: `http://127.0.0.1:${String(port)}`,
    supabase: stack.url,
    publishableKey: stack.publishableKey,
    secretKey: stack.secretKey,
  }),
)
const stop = () => {
  app.kill()
  destroyStack()
  process.exit()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
app.on('exit', () => {
  destroyStack()
})
