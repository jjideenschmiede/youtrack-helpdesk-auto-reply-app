import {fixupConfigRules} from '@eslint/compat';
import {FlatCompat} from '@eslint/eslintrc';
import js from '@eslint/js';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
  recommendedConfig: js.configs.recommended,
  allConfig: js.configs.all
});

export default tseslint.config(
  {files: ['**/*.{ts,tsx}']},
  {
    ignores: ['**/dist']
  },
  ...fixupConfigRules(
    compat.extends(
      '@jetbrains',
      '@jetbrains/eslint-config/react',
      '@jetbrains/eslint-config/browser',
      'plugin:react-hooks/recommended'
    )
  ),
  ...tseslint.configs.recommended,
  {
    plugins: {
      'react-refresh': reactRefresh
    },

    languageOptions: {
      globals: {
        ...globals.browser
      },

      parser: tseslint.parser
    },

    rules: {
      'react-refresh/only-export-components': [
        'warn',
        {
          allowConstantExport: true
        }
      ],
      'react/jsx-no-literals': 'off',
      'react/react-in-jsx-scope': 'off',
      'no-magic-numbers': 'off',
      complexity: 'off'
    }
  },
  {
    files: ['src/backend/**/*.ts', 'test/**/*.ts', '.gitlab/ci/*.ts', '*.config.ts', 'preview/*.ts'],

    languageOptions: {
      globals: {
        ...globals.node
      }
    },

    rules: {
      'no-console': 'off',
      camelcase: 'off'
    }
  }
);
