#### `ComboboxValue`  (data-slot: combobox-value)

#### `ComboboxTrigger`  (data-slot: combobox-trigger)  icons: ChevronDownIcon
- `[&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none size-4 text-muted-foreground`

#### `ComboboxClear`  (data-slot: combobox-clear)  icons: XIcon
- `pointer-events-none`

#### `ComboboxInput`  (data-slot: input-group-button)
- `w-auto`
- `group-has-data-[slot=combobox-clear]/input-group:hidden data-pressed:bg-transparent`

#### `ComboboxContent`  (data-slot: combobox-content)
- `isolate z-50`
- `cn-menu-target cn-menu-translucent group/combobox-content relative max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) min-w-[calc(var(--anchor-width)+--spacing(7))] origin-(--transform-origin) overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[chips=true]:min-w-(--anchor-width) data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-8 *:data-[slot=input-group]:border-input/30 *:data-[slot=input-group]:bg-input/50 *:data-[slot=input-group]:shadow-none dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`

#### `ComboboxList`  (data-slot: combobox-list)
- `no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0`

#### `ComboboxItem`  (data-slot: combobox-item)  icons: CheckIcon
- `relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2 flex size-4 items-center justify-center`
- `pointer-events-none`

#### `ComboboxGroup`  (data-slot: combobox-group)

#### `ComboboxLabel`  (data-slot: combobox-label)
- `px-2 py-1.5 text-xs text-muted-foreground`

#### `ComboboxCollection`  (data-slot: combobox-collection)

#### `ComboboxEmpty`  (data-slot: combobox-empty)
- `hidden w-full justify-center py-2 text-center text-sm text-muted-foreground group-data-empty/combobox-content:flex`

#### `ComboboxSeparator`  (data-slot: combobox-separator)
- `-mx-1 my-1 h-px bg-border`

#### `ComboboxChips`  (data-slot: combobox-chips)
- `flex min-h-8 flex-wrap items-center gap-1 rounded-2xl border border-transparent bg-input/50 bg-clip-padding px-2.5 py-1 text-sm transition-[color,box-shadow] duration-200 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 has-data-[slot=combobox-chip]:px-1 dark:has-aria-invalid:border-destructive/50 dark:has-aria-invalid:ring-destructive/40`

#### `ComboboxChip`  (data-slot: combobox-chip, combobox-chip-remove)  icons: XIcon
- `flex h-[calc(--spacing(5.25))] w-fit items-center justify-center gap-1 rounded-2xl bg-input px-1.5 text-xs font-medium whitespace-nowrap text-foreground has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-data-[slot=combobox-chip-remove]:pr-0.5 dark:bg-input/60`
- `-ml-0.5 size-4.5 opacity-50 hover:opacity-100 aria-disabled:pointer-events-none`
- `pointer-events-none`

#### `ComboboxChipsInput`  (data-slot: combobox-chip-input)
- `min-w-16 flex-1 outline-none`

#### `useComboboxAnchor`

