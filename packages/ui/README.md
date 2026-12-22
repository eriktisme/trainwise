# @repo/ui

The buttons, fields and badges of TrainWise's web pages, written once so the trainwise.dev site and the support console look and behave alike.
They are [shadcn/ui](https://ui.shadcn.com) components on Radix, copied into this package rather than installed, so they are ours to edit.

## Using it

An app imports a component by its file, such as `@repo/ui/components/button`, and adds `@import '@repo/ui/theme.css'` to its stylesheet after `@repo/brand/web.css`.
`theme.css` names shadcn's colours after Quiet tokens, such as `primary` for `accent`, and tells Tailwind to read this package's classes, which it otherwise skips because the apps find it under `node_modules`.
An app changes a component's size or colour for one place through `className`; `tailwind-merge` lets the app's class win over the component's own.

## Adding a component

Run `npx shadcn@latest add <name>` from `packages/ui`; the files land in `src/components/`.
shadcn writes them for its own theme, not Quiet, so each one needs the same changes:

- Its import of `cn` becomes `../lib/utils`, a relative path every app resolves; `@repo/ui/*` in `tsconfig.json` is only for the CLI.
- Quiet's `muted` is a text colour, so `bg-muted` becomes `bg-surface` and `text-muted-foreground` becomes `text-muted`.
- shadcn's names exist only as Tailwind colours, not CSS variables, so a raw `var(--secondary)` becomes the Quiet token's own, such as `var(--color-surface)`.
- shadcn's short state names, such as `data-active:` and `data-horizontal:`, come from a stylesheet we do not use, so they become Radix's own, `data-[state=active]:` and `data-[orientation=horizontal]:`.
- `cn` is also a package the CLI adds to `package.json`; remove it, since ours is `../lib/utils`.
- shadcn's stylesheet gives every border its colour and ours does not, so a bare `border-b` becomes `border-b border-border`, or it is drawn in the text's colour.
- Quiet's radius scale stops at `3xl`, so a pill's `rounded-4xl` becomes `rounded-full`.

`"use client"` stays only on a component that needs the browser, such as the Tabs; the Table renders on the server without it.

The Table's first and last columns sit flush with the page's edge, and a row does not light up under the pointer, since pressing one does nothing.

The Input also keeps its focus ring on an invalid field, where shadcn shows only the red one, so a keyboard user can see where they are; keep that when updating it.

The mobile app does not use this package: it draws with React Native, and takes Quiet from `@repo/brand` through Uniwind.
