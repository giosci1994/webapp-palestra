import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// Matches regional indicator flags, Extended Pictographic characters (excluding
// standard copyright/trademark signs), variation selector-16, keycaps and skin tones.
const EMOJI_RE = /(?:[\u{1F1E6}-\u{1F1FF}]{2}|(?![\u00A9\u00AE\u2122])\p{Extended_Pictographic}|\uFE0F|\u20E3|[\u{1F3FB}-\u{1F3FF}])/u

const noDecorativeEmoji = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow decorative emojis in frontend source files; use lucide-react icons instead.' },
    schema: [],
    messages: {
      vietato: 'Decorative emojis are not allowed in frontend/src; use a lucide-react icon instead.',
    },
  },
  create(context) {
    const verifica = (nodeOrLoc, testo) => {
      if (typeof testo === 'string' && EMOJI_RE.test(testo)) {
        context.report({
          ...(nodeOrLoc.type ? { node: nodeOrLoc } : { loc: nodeOrLoc }),
          messageId: 'vietato',
        })
      }
    }
    return {
      Literal(node) {
        if (typeof node.value === 'string') verifica(node, node.value)
        else if (node.regex) verifica(node, node.regex.pattern)
      },
      TemplateElement(node) {
        verifica(node, node.value.cooked ?? node.value.raw)
      },
      JSXText(node) {
        verifica(node, node.value)
      },
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          verifica(comment.loc, comment.value)
        }
      },
    }
  },
}

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
        // Injected by Vite (vite.config.js, define): the app version
        __APP_VERSION__: 'readonly',
      },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // The provider and its hook in the same file (useAuth, useSocket, ...) are
      // the usual context pattern: hot reloading handles them anyway
      'react-refresh/only-export-components': ['error', { allowExportNames: ['useAuth', 'useSocket', 'useAllenamentoInCorso', 'useNotifiche'] }],
    },
  },
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    plugins: {
      locale: {
        rules: {
          'no-decorative-emoji': noDecorativeEmoji,
        },
      },
    },
    rules: {
      'locale/no-decorative-emoji': 'error',
    },
  },
])
