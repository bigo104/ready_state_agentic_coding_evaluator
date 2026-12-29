import tseslint from "typescript-eslint";
export default [
  {
    ignores: [
      "**/dist/**",
      "coverage/**",
      "workspace/worktrees/**",
      "secrets/**",
      ".aws/**",
    ],
  },
  ...tseslint.configs.recommended,
];
