import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** An invite's preview in a chat says what it is: unlike the family's link, it does need an account. */
const invitePage = {
  name: 'invite-page',
  enforce: 'post',
  generateBundle(_, bundle) {
    const source = String(bundle['index.html'].source)
      .replace(/(<meta property="og:title" content=")[^"]*/, '$1دعوة لتعديل شجرة العائلة')
      .replace(/(<meta (?:property="og:description"|name="description") content=")[^"]*/g, '$1الدعوة لك بروحك. سوّ حسابك وعدّل الشجرة، بدون تحميل.')
    this.emitFile({ type: 'asset', fileName: 'invite.html', source })
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), invitePage],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
