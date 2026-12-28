import ts from "typescript-eslint";
export default ts.config(...ts.configs.recommended, {
  rules: {
    "no-empty": ["error", { allowEmptyCatch: true }],
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
  },
});
