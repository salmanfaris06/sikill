import '../src/libc';

// Without a constant, Bun tries to bundle both Linux imports from OpenTUI,
// including the optional musl package omitted on glibc hosts.
await Bun.build({
  entrypoints: ['src/cli.ts'],
  compile: { outfile: 'dist/sikill' },
  minify: true,
  define: { 'process.env.OPENTUI_LIBC': JSON.stringify(process.env.OPENTUI_LIBC || 'glibc') },
});
