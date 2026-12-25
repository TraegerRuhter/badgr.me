const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { ignores: ['dist/**', '.expo/**', 'node_modules/**', 'public/sw.js'] },
  { rules: { 'react/no-unescaped-entities': 'off', 'no-restricted-syntax': ['error', { selector: "UnaryExpression[operator='void'] > Identifier", message: 'Remove what is unused instead of hiding it.' }] } },
]);
