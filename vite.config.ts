import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({ root: 'web', plugins: [react()], build: { outDir: '../dist/web', emptyOutDir: true, assetsInlineLimit: 0 }, server: { port: 5178, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:4778' } } } })
