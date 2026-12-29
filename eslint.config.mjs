import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // New React Compiler rules in eslint-config-next 16. Existing hooks in the settings
      // menu, save, spelling, matching, Matchematics and math code trip them; kept as warnings
      // until those are reworked, so the upgrade itself changes no behavior.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      // An effect's return value is its cleanup, so an expression body like
      // `useEffect(() => window.scrollTo(...))` hands React whatever that call returns. Newer
      // Chrome returns a Promise from scrollTo, which crashed the spelling quiz. Use braces.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.name=/^use(Layout|Insertion)?Effect$/] > ArrowFunctionExpression[body.type!='BlockStatement'][body.type!='ArrowFunctionExpression']",
          message: "Give effects a block body ({ ... }) so they can't return a non-function as their cleanup.",
        },
      ],
    },
  },
  {
    ignores: [".next/**", "out/**", "build/**", "next-env.d.ts"],
  },
];

export default eslintConfig;
