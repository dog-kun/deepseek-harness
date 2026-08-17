/** CSS Modules type declaration — allows `import styles from './x.module.css'` in TSX. */
declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>
  export default classes
}
