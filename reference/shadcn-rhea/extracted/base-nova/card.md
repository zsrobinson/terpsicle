#### `Card`  (data-slot: card)
- `group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground ring-1 ring-foreground/10 [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl`

#### `CardHeader`  (data-slot: card-header)
- `group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)`

#### `CardTitle`  (data-slot: card-title)
- `cn-font-heading text-base leading-snug font-medium group-data-[size=sm]/card:text-sm`

#### `CardDescription`  (data-slot: card-description)
- `text-sm text-muted-foreground`

#### `CardAction`  (data-slot: card-action)
- `col-start-2 row-span-2 row-start-1 self-start justify-self-end`

#### `CardContent`  (data-slot: card-content)
- `px-(--card-spacing)`

#### `CardFooter`  (data-slot: card-footer)
- `flex items-center rounded-b-xl border-t bg-muted/50 p-(--card-spacing)`

