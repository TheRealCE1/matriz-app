// Configuración única de ESLint (flat config) para servidor, cliente y esquemas compartidos.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '.venv/**',
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      // Robot de ayuda copiado tal cual de la skill zf-faq-bot (three.js incluido).
      'frontend/public/vendor/**',
      'backend/data/**',
      'data-source/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['backend/**/*.ts', 'shared/**/*.ts', 'e2e/**/*.ts', '*.js', '*.cjs', '*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['frontend/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  prettier,
);
