import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The API's CORS list allows only these ports, so fail loudly instead of moving to another one.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
})
