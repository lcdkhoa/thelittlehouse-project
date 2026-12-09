import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import reactPlugin from "eslint-plugin-react";
import hooksPlugin from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import prettierConfig from "eslint-config-prettier";
import storybook from "eslint-plugin-storybook";

export default tseslint.config(
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "public/**",
      "tsconfig.tsbuildinfo",
      ".superpowers/**",
      "*.local/**",
      "design-review.local/**",
      // Mã spike đo Cloudflare Workers (D-367, đã dừng epic). Chạy trên runtime
      // Workers + Node script, không phải trên app Next — global của nó
      // (`Response`, `Buffer`, `process`, `console`) không có trong cấu hình
      // này nên `no-undef` báo sai hàng loạt. Không phải mã sản phẩm, không
      // deploy ở đâu, giữ lại chỉ để dựng lại phép đo trong `workers/asr/PROBE.md`.
      "workers/**",
      // Icon showcase generator script & auto-generated icons data (Node/browser dev showcase scripts)
      "src/components/icons/generate-icon-data.js",
      "src/components/icons/icons-data.js",
      "storybook-static/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    plugins: {
      "@next/next": nextPlugin,
      react: reactPlugin,
      "react-hooks": hooksPlugin,
    },
    languageOptions: {
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      "react/react-in-jsx-scope": "off",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // Allow intentionally-unused identifiers when prefixed with `_`.
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  ...storybook.configs["flat/recommended"].map((c) => ({
    ...c,
    files: ["**/*.stories.tsx"],
  })),
  prettierConfig,
);
