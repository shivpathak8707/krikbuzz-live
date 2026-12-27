import { defineConfig } from 'vite'
import tailwind from '@tailwindcss/vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
export default defineConfig({
  plugins: [
    tailwind(),
    {
      name: 'krikbuzz-offline',
      apply: 'build',
      writeBundle({ dir }, bundle) {
        const files = [
          '/',
          '/manifest.webmanifest',
          '/icon-180.png',
          '/icon-192.png',
          '/icon-512.png',
          ...Object.keys(bundle)
            .filter((k) => k.startsWith('assets/'))
            .map((k) => '/' + k),
        ]
        const sw = readFileSync('src/sw.js', 'utf8').replace(
          '__ASSETS__',
          JSON.stringify(files),
        )
        const version = createHash('sha256')
          .update(sw)
          .update(readFileSync(dir + '/index.html'))
          .digest('hex')
          .slice(0, 16)
        writeFileSync(
          dir + '/sw.js',
          sw.replace('__VERSION__', JSON.stringify(version)),
        )
      },
    },
  ],
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.local/**',
        '**/.cache/**',
      ],
    },
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
})
