/**
 * The site uses @noahwright/design's default orange and purple palette as is;
 * the package stylesheet sets it as CSS custom properties. These are the same
 * colors as plain strings, for the generated SVG logo/favicon, which can't
 * read CSS variables.
 */
export { defaultTheme as theme, defaultDarkTheme as darkTheme } from "@noahwright/design/palette";
