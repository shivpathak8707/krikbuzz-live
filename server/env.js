import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'
// Resolve relative to the source tree even when invoked from another directory.
dotenv.config({
  path: fileURLToPath(new URL('../.env', import.meta.url)),
  quiet: true,
})
