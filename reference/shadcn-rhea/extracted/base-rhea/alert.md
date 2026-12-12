#### `alertVariants`
- `group/alert relative grid w-full gap-0.5 rounded-2xl border px-4 py-3 text-left text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2.5 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4`
- default: `bg-card text-card-foreground`
- destructive: `bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current`

#### `Alert`  (data-slot: alert)

#### `AlertTitle`  (data-slot: alert-title)
- `font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground`

#### `AlertDescription`  (data-slot: alert-description)
- `text-sm text-balance text-muted-foreground md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4`

#### `AlertAction`  (data-slot: alert-action)
- `absolute top-2.5 right-3`

